export type Statement = { text: string; params: unknown[] }

export type Database = {
  /** all statements in one transaction and, on Neon, one HTTP request */
  transaction(statements: Statement[]): Promise<Record<string, unknown>[][]>
}

export type RowCounts = { counters: number; events: number }

/** Small store without compute billing (Upstash Redis) so that "nothing new" never wakes Neon. */
export type ChangeStore = {
  /** counts the request for rate limiting and returns what is known about the account */
  begin(account: string, minute: number): Promise<{ requests: number; known: boolean; seq: number | null; rows: RowCounts }>
  /** counts a key the server does not know; returns how many there were that day */
  stranger(day: number): Promise<number>
  /** whether the database may be used: false once `limit` other windows of the day are taken */
  reserve(day: number, window: number, limit: number): Promise<boolean>
  forgetSeq(account: string): Promise<void>
  /** remembers the account as existing and raises the stored sequence number, never lowers it */
  finish(account: string, seq: number | null, added: RowCounts): Promise<void>
  remove(account: string): Promise<void>
}
