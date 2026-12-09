/** Maps the local tables to the records of the sync protocol and merges remote ones. */
import { db, type OutboxEntry } from '../db/db'
import { isValidRecord } from '../domain/backup'
import { decodeHlc, encodeHlc } from '../domain/hlc'
import { LIMITS } from '../domain/protocol'
import { dictionaries } from '../i18n'
import { addEntry, emptyTally, isEmptyEntry, tally, type SyncLogEntry, type Tally } from '../domain/syncLog'
import type { Lang } from '../domain/types'
import { isSample, outboxEntry } from '../db/outbox'
import { nextHlc } from '../domain/hlc'
import { mergeRecords, patch } from '../domain/merge'
import type { Change, Entity } from '../domain/protocol'

type Stored = Record<string, unknown> & { updatedAt: string }

const tableFor = (entity: Exclude<Entity, 'settings'>) =>
  (entity === 'category' ? db.categories : entity === 'counter' ? db.counters : db.events) as unknown as {
    get(id: string): Promise<Stored | undefined>
    put(record: Stored): Promise<unknown>
  }

async function read(entity: Entity, id: string): Promise<Stored | undefined> {
  if (entity !== 'settings') return tableFor(entity).get(id)
  const value = (await db.meta.get('settings'))?.value as Stored | undefined
  return value?.updatedAt ? { ...value, id: 'settings' } : undefined
}

export async function toChanges(entries: OutboxEntry[]): Promise<Change[]> {
  const changes: Change[] = []
  for (const { entity, id } of entries) {
    const data = await read(entity, id)
    if (data) changes.push({ entity, id, updatedAt: data.updatedAt, data })
  }
  return changes
}

/** Every local record (including deletion markers) as an outbox entry. */
export async function allEntries(): Promise<OutboxEntry[]> {
  const entries: OutboxEntry[] = []
  const add = (entity: Entity, records: { id: string; updatedAt: string }[]) => {
    for (const r of records) if (!isSample(r.id)) entries.push(outboxEntry(entity, r.id, r.updatedAt))
  }
  add('category', await db.categories.toArray())
  add('counter', await db.counters.toArray())
  add('event', (await db.events.toArray()).filter((e) => !isSample(e.counterId)))
  const settings = await read('settings', 'settings')
  if (settings) add('settings', [{ id: 'settings', updatedAt: settings.updatedAt }])
  return entries
}

const writeRecord = async (entity: Entity, record: Stored) =>
  entity === 'settings' ? db.meta.put({ key: 'settings', value: record }) : void (await tableFor(entity as Exclude<Entity, 'settings'>).put(record))

export type Applied = {
  /** a merge produced a record that has to be sent again */
  resend: boolean
  received: Tally
  merged: number
  skipped: number
  restored: number
}

/**
 * Takes over remote records and merges them with the local ones field by field. Call inside a
 * transaction. Reports what changed on this device.
 */
export async function applyRemote(changes: Change[]): Promise<Applied> {
  let newest = ((await db.meta.get('hlc'))?.value as string | undefined) ?? ''
  const node = ((await db.meta.get('node'))?.value as string | undefined) ?? 'merge'
  let resend = false
  const result: Applied = { resend: false, received: emptyTally(), merged: 0, skipped: 0, restored: 0 }
  /** a new local stamp, ordered after everything seen so far */
  const stamp = () => (newest = nextHlc(newest, node, Date.now()))

  const touched = new Set<string>()
  for (const change of changes) {
    const id = change.entity === 'settings' ? 'settings' : change.id
    const incoming = { ...change.data, id, updatedAt: change.updatedAt } as Stored
    // written by a faulty or foreign client: skipped rather than shown broken
    if (!isValidRecord[change.entity](incoming)) {
      result.skipped++
      continue
    }
    if (change.updatedAt > newest) newest = change.updatedAt
    if (change.entity === 'counter') touched.add(id)
    if (change.entity === 'event' && typeof change.data.counterId === 'string') touched.add(change.data.counterId)

    const local = await read(change.entity, id)
    const { outcome, record } = local ? mergeRecords(local, incoming) : { outcome: 'remote' as const, record: incoming }
    if (outcome === 'local') continue
    tally(result.received, change.entity, incoming.deleted === true ? 'deleted' : local ? 'changed' : 'added', incoming.counterId)
    if (outcome === 'remote') {
      await writeRecord(change.entity, record)
      await db.outbox.delete(`${change.entity}:${id}`)
    } else {
      const updatedAt = stamp()
      await writeRecord(change.entity, { ...record, updatedAt })
      await db.outbox.put(outboxEntry(change.entity, id, updatedAt))
      resend = true
      result.merged++
    }
  }

  // A counter deleted for good on one device may still have been counted on another one:
  // those counts must not disappear, so the counter comes back in the archive.
  for (const id of touched) {
    const counter = await db.counters.get(id)
    if (!counter?.deleted) continue
    const live = await db.events.where('counterId').equals(id).filter((e) => !e.deleted).count()
    if (!live) continue
    const lang = ((await db.meta.get('settings'))?.value as { lang?: Lang } | undefined)?.lang ?? 'en'
    const updatedAt = stamp()
    await db.counters.put(patch(counter, { deleted: false, archived: true, name: dictionaries[lang]['counter.restored'] }, updatedAt))
    await db.outbox.put(outboxEntry('counter', id, updatedAt))
    resend = true
    result.restored++
  }

  // later local edits must be ordered after everything seen from other devices
  if (newest) await db.meta.put({ key: 'hlc', value: newest })
  return { ...result, resend }
}

/** Adds an entry to the overview of recent syncs. Call inside a transaction. */
export async function saveLogEntry(entry: SyncLogEntry) {
  const log = ((await db.meta.get('syncLog'))?.value as SyncLogEntry[] | undefined) ?? []
  if (!isEmptyEntry(entry)) await db.meta.put({ key: 'syncLog', value: addEntry(log, entry) })
}

/**
 * After the server refused stamps from a clock that ran ahead (and the clock is right again):
 * gives the waiting records stamps from now on. They never reached the server, so no other
 * device knows the old ones. Call inside a transaction.
 */
export async function restampFuture(serverNow: number) {
  const limit = serverNow + LIMITS.clockSkewMs
  const future = (stamp: unknown) => typeof stamp === 'string' && decodeHlc(stamp).millis > limit
  const node = ((await db.meta.get('node'))?.value as string | undefined) ?? 'merge'
  let last = encodeHlc({ millis: Math.min(Date.now(), limit), counter: 0, node })
  const stamp = () => (last = nextHlc(last, node, Date.now()))

  for (const entry of await db.outbox.toArray()) {
    const record = await read(entry.entity, entry.id)
    if (!record || !future(record.updatedAt)) continue
    const updatedAt = stamp()
    const fixed: Stored = { ...record, updatedAt }
    if (record.fieldStamps) {
      fixed.fieldStamps = Object.fromEntries(
        Object.entries(record.fieldStamps as Record<string, string>).map(([k, v]) => [k, future(v) ? updatedAt : v]),
      )
    }
    if (future(record.createdAt)) fixed.createdAt = updatedAt
    await writeRecord(entry.entity, fixed)
    await db.outbox.put(outboxEntry(entry.entity, entry.id, updatedAt))
  }
  // the clock no longer runs ahead of the server
  await db.meta.put({ key: 'hlc', value: last })
}

