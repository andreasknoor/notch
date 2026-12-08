/** Maps the local tables to the records of the sync protocol and merges remote ones. */
import { db, type OutboxEntry } from '../db/db'
import { isSample, outboxEntry } from '../db/outbox'
import { isNewer } from '../domain/merge'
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

/** Takes over remote records that are newer than the local ones. Call inside a transaction. */
export async function applyRemote(changes: Change[]) {
  let newest = ((await db.meta.get('hlc'))?.value as string | undefined) ?? ''
  for (const change of changes) {
    const id = change.entity === 'settings' ? 'settings' : change.id
    const local = await read(change.entity, id)
    if (change.updatedAt > newest) newest = change.updatedAt
    if (!isNewer(change.updatedAt, local?.updatedAt)) continue
    const record = { ...change.data, id, updatedAt: change.updatedAt }
    if (change.entity === 'settings') await db.meta.put({ key: 'settings', value: record })
    else await tableFor(change.entity).put(record)
    await db.outbox.delete(`${change.entity}:${id}`)
  }
  // later local edits must be ordered after everything seen from other devices
  if (newest) await db.meta.put({ key: 'hlc', value: newest })
}
