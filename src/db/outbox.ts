import type { Entity } from '../domain/protocol'
import { db, type OutboxEntry } from './db'

const listeners = new Set<() => void>()

export function onLocalChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const notifyLocalChange = () => listeners.forEach((l) => l())

/** Sample data of the dev server never leaves the device. */
export const isSample = (id: string) => id.startsWith('demo-')

export const outboxEntry = (entity: Entity, id: string, updatedAt: string): OutboxEntry => ({
  ref: `${entity}:${id}`,
  entity,
  id,
  updatedAt,
})

/** Remembers changed records for the next sync. Call inside the writing transaction. */
export const track = (entity: Entity, ids: string[], updatedAt: string) =>
  trackRecords(entity, ids.map((id) => ({ id, updatedAt })))

/** Like `track`, for records that each carry their own timestamp. */
export async function trackRecords(entity: Entity, records: { id: string; updatedAt: string }[]) {
  if (!(await db.meta.get('sync'))) return
  let own = records.filter((r) => !isSample(r.id))
  if (entity === 'event') {
    const events = await db.events.bulkGet(own.map((r) => r.id))
    own = own.filter((_, i) => !isSample(events[i]?.counterId ?? ''))
  }
  const entries = own.map((r) => outboxEntry(entity, r.id, r.updatedAt))
  if (entries.length) await db.outbox.bulkPut(entries)
}
