export type Statement = { text: string; params: unknown[] }

export type Database = {
  /** all statements in one transaction and, on Neon, one HTTP request */
  transaction(statements: Statement[]): Promise<Record<string, unknown>[][]>
}

export type RowCounts = { counters: number; events: number; categories: number; bytes: number }

/** Small store without compute billing (Upstash Redis) so that "nothing new" never wakes Neon. */
export type ChangeStore = {
  /** counts the request for rate limiting and returns what is known about the account */
  begin(
    account: string,
    minute: number,
  ): Promise<{ requests: number; blocked: boolean; known: boolean; seq: number | null; rows: RowCounts; totalBytes: number }>
  /** counts a key the server does not know; returns how many there were that day */
  stranger(day: number): Promise<number>
  /**
   * Whether the database may be used: false once `limit` other windows of the day are taken,
   * or once this account has used `accountLimit` windows of its own.
   */
  reserve(account: string, day: number, window: number, limit: number, accountLimit: number): Promise<boolean>
  forgetSeq(account: string): Promise<void>
  /** remembers the account as existing, raises the stored sequence number (never lowers it) and adds the new rows and bytes */
  finish(account: string, seq: number | null, added: RowCounts, minute: number): Promise<void>
  /** forgets the account; a block stays */
  remove(account: string): Promise<void>
  /** for the admin app */
  block(account: string): Promise<void>
  unblock(account: string): Promise<void>
  /** blocked accounts, and the minute of the last request per account */
  overview(): Promise<{ blocked: string[]; seen: Map<string, number> }>
}
