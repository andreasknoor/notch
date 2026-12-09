/** What a sync exchanged, kept on the device for the overview in the settings. */
import type { Entity } from './protocol'

export type Kind = 'added' | 'changed' | 'deleted'

export type Tally = {
  counts: Partial<Record<Entity, Partial<Record<Kind, number>>>>
  /** counts (event records) per counter id */
  byCounter: Record<string, number>
}

export type SyncLogEntry = {
  at: number
  /** a normal sync, or connecting this device to an account */
  kind: 'sync' | 'connect'
  /** from this device to the server */
  sent: Tally
  /** from the server into this device */
  received: Tally
  /** records that kept changes of both sides */
  merged: number
  /** broken records from the server that were not taken over */
  skipped: number
  /** counters brought back because another device still counted on them */
  restored: number
}

export const LOG_SIZE = 10

export const emptyTally = (): Tally => ({ counts: {}, byCounter: {} })

export const emptyEntry = (kind: SyncLogEntry['kind'], at: number): SyncLogEntry => ({
  at,
  kind,
  sent: emptyTally(),
  received: emptyTally(),
  merged: 0,
  skipped: 0,
  restored: 0,
})

export function tally(target: Tally, entity: Entity, kind: Kind, counterId?: unknown) {
  const kinds = (target.counts[entity] ??= {})
  kinds[kind] = (kinds[kind] ?? 0) + 1
  if (entity === 'event' && typeof counterId === 'string') target.byCounter[counterId] = (target.byCounter[counterId] ?? 0) + 1
}

/**
 * How a record that is sent looks to the server. A deletion marker is a deletion; a count whose
 * stamp is still its recording time is new, and so is a record never changed field by field.
 */
export function sentKind(entity: Entity, data: Record<string, unknown>): Kind {
  if (data.deleted === true) return 'deleted'
  if (entity === 'settings') return 'changed'
  if (entity === 'event') return data.createdAt === data.updatedAt ? 'added' : 'changed'
  return data.fieldStamps ? 'changed' : 'added'
}

const isEmptyTally = (t: Tally) => Object.keys(t.counts).length === 0

export const isEmptyEntry = (e: SyncLogEntry) =>
  isEmptyTally(e.sent) && isEmptyTally(e.received) && !e.merged && !e.skipped && !e.restored

/** Newest first; entries without any exchange are not kept. */
export const addEntry = (log: readonly SyncLogEntry[], entry: SyncLogEntry): SyncLogEntry[] =>
  isEmptyEntry(entry) ? [...log] : [entry, ...log].slice(0, LOG_SIZE)

export function mergeInto(target: SyncLogEntry, received: Tally, extra: Pick<SyncLogEntry, 'merged' | 'skipped' | 'restored'>) {
  for (const [entity, kinds] of Object.entries(received.counts) as [Entity, Partial<Record<Kind, number>>][]) {
    const into = (target.received.counts[entity] ??= {})
    for (const [kind, n] of Object.entries(kinds) as [Kind, number][]) into[kind] = (into[kind] ?? 0) + n
  }
  for (const [id, n] of Object.entries(received.byCounter)) target.received.byCounter[id] = (target.received.byCounter[id] ?? 0) + n
  target.merged += extra.merged
  target.skipped += extra.skipped
  target.restored += extra.restored
}
