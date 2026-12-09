/** Turning sync on and off, connecting a device and renewing the key. */
import { db } from '../db/db'
import { isSample } from '../db/outbox'
import { LIMITS, type Change } from '../domain/protocol'
import { generateKey } from '../domain/syncKey'
import { deleteAccount, postSync, SyncFailure } from './api'
import { deviceId, exclusive, getSyncState, runSync, TABLES, type SyncState } from './engine'
import { allEntries, applyRemote, saveLogEntry, toChanges } from './records'
import { emptyEntry, mergeInto } from '../domain/syncLog'

export async function enableSync() {
  await db.transaction('rw', TABLES(), async () => {
    if (await getSyncState()) return
    const state: SyncState = { key: generateKey(), cursor: 0, create: true, keySaved: false }
    await db.meta.put({ key: 'sync', value: state })
    await db.outbox.clear()
    await db.outbox.bulkPut(await allEntries())
  })
  await runSync('push')
}

export const hasLocalData = async () =>
  (await db.counters.filter((c) => !c.deleted && !isSample(c.id)).count()) +
    (await db.categories.filter((c) => !c.deleted && !isSample(c.id)).count()) >
  0

async function fetchAll(key: string) {
  const device = await deviceId()
  const changes: Change[] = []
  let cursor = 0
  for (;;) {
    const response = await postSync(key, { cursor, device, changes: [] })
    if (!response) return { changes, cursor }
    changes.push(...response.changes)
    cursor = response.cursor
    if (!response.more) return { changes, cursor }
  }
}

/**
 * Connects to an existing account. Local data is only touched after the server has
 * answered, so a mistyped key or a lost connection changes nothing.
 */
export async function connect(key: string, mode: 'merge' | 'discard') {
  const remote = await fetchAll(key)
  await db.transaction('rw', TABLES(), async () => {
    if (mode === 'discard') {
      await Promise.all([db.categories.clear(), db.counters.clear(), db.events.clear(), db.meta.delete('settings')])
    }
    await db.outbox.clear()
    const state: SyncState = { key, cursor: remote.cursor, keySaved: true, lastSyncAt: Date.now() }
    await db.meta.put({ key: 'sync', value: state })
    const applied = await applyRemote(remote.changes)
    const log = emptyEntry('connect', Date.now())
    mergeInto(log, applied.received, applied)
    await saveLogEntry(log)
    if (mode === 'merge') {
      const known = new Set(remote.changes.map((c) => `${c.entity}:${c.id}:${c.updatedAt}`))
      await db.outbox.bulkPut((await allEntries()).filter((e) => !known.has(`${e.ref}:${e.updatedAt}`)))
    }
  })
  await runSync('push')
}

/** Moves the data to a new account and deletes the old one, which locks out other devices. */
export async function renewKey() {
  await runSync('push')
  await exclusive(async () => {
    const state = await getSyncState()
    if (!state) return
    if (state.error) throw new SyncFailure(state.error)
    const key = generateKey()
    const device = await deviceId()
    const all = await toChanges(await allEntries())
    let cursor = 0
    try {
      let offset = 0
      do {
        const changes = all.slice(offset, offset + LIMITS.changesPerRequest)
        const response = await postSync(key, { cursor, device, create: offset === 0, changes })
        cursor = response?.cursor ?? cursor
        offset += LIMITS.changesPerRequest
      } while (offset < all.length)
      await deleteAccount(state.key)
    } catch (error) {
      await deleteAccount(key).catch(() => undefined)
      throw error
    }
    const now = Date.now()
    const next: SyncState = { key, cursor, keySaved: false, lastSyncAt: now, lastPushAt: now }
    await db.meta.put({ key: 'sync', value: next })
  })
}

export async function disconnect(deleteServerData: boolean) {
  await exclusive(async () => {
    const state = await getSyncState()
    if (!state) return
    if (deleteServerData) await deleteAccount(state.key)
    await db.transaction('rw', db.meta, db.outbox, async () => {
      await db.meta.delete('sync')
      await db.outbox.clear()
    })
  })
}
