/** One sync run: send the outbox, merge what is new. */
import { db, type OutboxEntry } from '../db/db'
import { notifyLocalChange } from '../db/outbox'
import type { Change } from '../domain/protocol'
import { postSync, SyncFailure, type SyncErrorCode } from './api'
import { applyRemote, restampFuture, saveLogEntry, toChanges } from './records'
import { emptyEntry, mergeInto, sentKind, tally } from '../domain/syncLog'
import { LIMITS } from '../domain/protocol'

export type SyncState = {
  key: string
  cursor: number
  /** the account still has to be created on the server */
  create?: boolean
  /** the user confirmed having stored the key */
  keySaved?: boolean
  lastSyncAt?: number
  lastPushAt?: number
  lastAttemptAt?: number
  lastChangeAt?: number
  error?: SyncErrorCode
}

export const TABLES = () => [db.categories, db.counters, db.events, db.meta, db.outbox]

export const getSyncState = async () => (await db.meta.get('sync'))?.value as SyncState | undefined

export const patchSyncState = (changes: Partial<SyncState>) =>
  db.transaction('rw', db.meta, async () => {
    const state = await getSyncState()
    if (state) await db.meta.put({ key: 'sync', value: { ...state, ...changes } })
  })

export async function deviceId(): Promise<string> {
  const existing = (await db.meta.get('node'))?.value as string | undefined
  if (existing) return existing
  const node = crypto.randomUUID().slice(0, 8)
  await db.meta.put({ key: 'node', value: node })
  return node
}

// Browsers cap the body of a request that outlives the page.
const KEEPALIVE_BYTES = 60_000

function fitKeepalive(changes: Change[]): Change[] {
  let bytes = 200
  const encoder = new TextEncoder()
  const fitting = changes.findIndex((c) => (bytes += encoder.encode(JSON.stringify(c)).length + 1) > KEEPALIVE_BYTES)
  return fitting < 0 ? changes : changes.slice(0, fitting)
}

let queue: Promise<unknown> = Promise.resolve()

/** Runs one at a time, also across tabs. */
export function exclusive<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('notch-sync', task) as Promise<T>
  const result = queue.then(task, task)
  queue = result.catch(() => undefined)
  return result
}

async function run(mode: 'push' | 'pull', keepalive: boolean, retried = false): Promise<void> {
  const state = await getSyncState()
  if (!state || state.error === 'gone') return
  await patchSyncState({ lastAttemptAt: Date.now() })
  const device = await deviceId()
  // what this run exchanged, over all of its requests
  const log = emptyEntry('sync', Date.now())

  try {
    for (;;) {
      const current = await getSyncState()
      if (current?.key !== state.key) return
      const entries: OutboxEntry[] = mode === 'push' ? await db.outbox.limit(LIMITS.changesPerRequest).toArray() : []
      let changes = await toChanges(entries)
      if (keepalive) changes = fitKeepalive(changes)

      const response = await postSync(
        state.key,
        { cursor: current.cursor, device, create: current.create, changes },
        keepalive,
      )

      let merged = false
      const done = await db.transaction('rw', TABLES(), async () => {
        const latest = await getSyncState()
        if (latest?.key !== state.key) return true
        for (const c of changes) tally(log.sent, c.entity, sentKind(c.entity, c.data), c.data.counterId)
        if (response) {
          const applied = await applyRemote(response.changes)
          merged = applied.resend
          mergeInto(log, applied.received, applied)
        }
        // keep entries that changed again while the request was on its way
        const sent = new Map(changes.map((c) => [`${c.entity}:${c.id}`, c.updatedAt]))
        for (const entry of await db.outbox.bulkGet([...sent.keys()])) {
          if (entry && entry.updatedAt === sent.get(entry.ref)) await db.outbox.delete(entry.ref)
        }
        const now = Date.now()
        await db.meta.put({
          key: 'sync',
          value: {
            ...latest,
            cursor: response?.cursor ?? latest.cursor,
            create: false,
            error: undefined,
            lastSyncAt: now,
            lastPushAt: changes.length ? now : latest.lastPushAt,
          } satisfies SyncState,
        })
        const full = entries.length === LIMITS.changesPerRequest
        const finished = keepalive || !(response?.more || full)
        if (finished) await saveLogEntry(log)
        return finished
      })
      // fields of both devices survived a conflict: the combined record goes out with the normal push
      if (merged) notifyLocalChange()
      if (done) return
    }
  } catch (error) {
    if (!(error instanceof SyncFailure)) throw error
    // The clock ran ahead when the changes were made but is right now: restamp them and go on.
    // If it still runs ahead, the user has to set it, and the error says so.
    const { serverNow } = error
    if (error.code === 'clock' && serverNow && !retried && Date.now() <= serverNow + LIMITS.clockSkewMs) {
      await db.transaction('rw', TABLES(), () => restampFuture(serverNow))
      return run(mode, keepalive, true)
    }
    // Leaving the app: the browser may cut the request off (the computer going to sleep, the
    // network switching off). The changes stay in the outbox; this is no failure to report, and
    // the attempt that never left the device must not hold back the next one.
    if (keepalive && error.code === 'offline') {
      await patchSyncState({ lastAttemptAt: state.lastAttemptAt })
      return
    }
    await patchSyncState({ error: error.code })
    // what got through before the failure
    await db.transaction('rw', db.meta, () => saveLogEntry(log))
  }
}

export const runSync = (mode: 'push' | 'pull', { keepalive = false } = {}) => exclusive(() => run(mode, keepalive))
