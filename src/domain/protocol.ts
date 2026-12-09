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
  categories: 100,
  /** stored data per account, about 80,000 counts */
  accountBytes: 20_000_000,
  /** stored data of all accounts together, below the 0.5 GB of the free Neon plan */
  totalBytes: 350_000_000,
  /** five-minute database windows one account may use per day, so no single key can use up the shared ones */
  accountWindowsPerDay: 24,
  /** how far ahead of the server a device clock may be */
  clockSkewMs: 300_000,
  /** requests per minute and IP address, per server instance */
  requestsPerMinutePerIp: 60,
  /** keys the server does not know yet (new accounts, typos, guesses) that may reach the database per day, in total */
  strangersPerDay: 20,
  /** five-minute windows per day in which the database may be used at all: caps what any abuse can cost */
  databaseWindowsPerDay: 40,
  requestsPerMinute: 60,
} as const
