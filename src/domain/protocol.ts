/** Wire format of POST /api/sync, shared by app and server. */
export const ENTITIES = ['category', 'counter', 'event', 'settings'] as const
export type Entity = (typeof ENTITIES)[number]

export type Change = {
  entity: Entity
  id: string
  /** HLC; the newer one wins */
  updatedAt: string
  data: Record<string, unknown>
}

export type SyncRequest = {
  cursor: number
  device: string
  /** create the account if it does not exist yet (only when turning sync on) */
  create?: boolean
  changes: Change[]
}

export type SyncResponse = { cursor: number; changes: Change[]; more: boolean }

export const LIMITS = {
  changesPerRequest: 5000,
  recordBytes: 4096,
  counters: 200,
  events: 200_000,
  requestsPerMinute: 60,
} as const
