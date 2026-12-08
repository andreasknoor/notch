/**
 * What the local admin app does with sync accounts. It never reads the content of records,
 * only counts them. Blocking and unblocking touch the change store only, never the database.
 */
import type { ChangeStore, Database } from '../types.js'

export type Account = {
  /** sha256 of the sync key */
  id: string
  blocked: boolean
  /** false: blocked, but there is no data in the database (any more) */
  exists: boolean
  createdAt: string | null
  /** last request of any device, also one that did not reach the database */
  lastSeenAt: string | null
  devices: number
  counters: number
  events: number
  bytes: number
}

const LIST = `
select a.id, a.created_at, a.last_seen_at,
  count(distinct c.device_id) as devices,
  count(*) filter (where c.entity = 'counter' and c.payload->>'deleted' is distinct from 'true') as counters,
  count(*) filter (where c.entity = 'event' and c.payload->>'deleted' is distinct from 'true') as events,
  coalesce(sum(pg_column_size(c.payload)), 0) as bytes
from accounts a
left join changes c on c.account_id = a.id
group by a.id`

export const isAccountId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)

export async function listAccounts(db: Database, store: ChangeStore): Promise<Account[]> {
  const [[rows = []], { blocked, seen }] = await Promise.all([db.transaction([{ text: LIST, params: [] }]), store.overview()])
  const isBlocked = new Set(blocked)
  const accounts: Account[] = rows.map((r) => {
    const id = r.id as string
    const request = (seen.get(id) ?? 0) * 60_000
    const sync = new Date(r.last_seen_at as string).getTime()
    return {
      id,
      blocked: isBlocked.delete(id),
      exists: true,
      createdAt: new Date(r.created_at as string).toISOString(),
      lastSeenAt: new Date(Math.max(request, sync)).toISOString(),
      devices: Number(r.devices),
      counters: Number(r.counters),
      events: Number(r.events),
      bytes: Number(r.bytes),
    }
  })
  for (const id of isBlocked) {
    accounts.push({ id, blocked: true, exists: false, createdAt: null, lastSeenAt: null, devices: 0, counters: 0, events: 0, bytes: 0 })
  }
  return accounts.sort((a, b) => (b.lastSeenAt ?? '').localeCompare(a.lastSeenAt ?? ''))
}

/** Removes all data of the account. A block stays in place. */
export async function removeAccount(db: Database, store: ChangeStore, id: string) {
  await db.transaction([{ text: 'delete from accounts where id = $1', params: [id] }])
  await store.remove(id)
}
