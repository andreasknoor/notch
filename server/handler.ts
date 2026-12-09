/** The sync API, independent of Neon and Upstash so it can be tested and run locally. */
import { createHash } from 'node:crypto'
import { ENTITIES, LIMITS, type Change, type SyncRequest, type SyncResponse } from '../src/domain/protocol.js'
import { parseKey } from '../src/domain/syncKey.js'
import type { ChangeStore, Database } from './types.js'

export type Services = {
  db: Database
  store: ChangeStore
  now?: () => number
  /** false if this IP address is sending too much */
  allowIp?: (ip: string, now: number) => boolean
}

const MAX_BODY = 4_000_000

// Both statements of a sync. The first one also creates or touches the account; that row
// lock serialises concurrent syncs, so no device can skip a sequence number. It returns how
// many bytes each written row adds, so the stored amount can be capped without a query.
const UPSERT = `
with created as (
  insert into accounts (id) select $1 where $2::boolean on conflict (id) do nothing returning id
), touched as (
  update accounts set last_seen_at = now() where id = $1 returning id
), account as (
  select id from created union select id from touched
), incoming as (
  select * from jsonb_to_recordset($4::text::jsonb) as c(entity text, id text, "updatedAt" text, data jsonb)
), written as (
insert into changes (account_id, entity, entity_id, updated_at, payload, device_id)
select account.id, c.entity, c.id, c."updatedAt", c.data, $3
from account, incoming c
on conflict (account_id, entity, entity_id) do update
  set seq = nextval(pg_get_serial_sequence('changes', 'seq')),
      updated_at = excluded.updated_at, payload = excluded.payload, device_id = excluded.device_id
  where excluded.updated_at > changes.updated_at
returning entity, entity_id, (xmax = 0) as inserted, octet_length(payload::text) as size
), old as (
  -- sees the rows as they were before this statement
  select ch.entity, ch.entity_id, octet_length(ch.payload::text) as size
  from changes ch join incoming c on ch.account_id = $1 and ch.entity = c.entity and ch.entity_id = c.id
)
select w.entity, w.inserted, w.size - coalesce(o.size, 0) as delta
from written w left join old o on o.entity = w.entity and o.entity_id = w.entity_id`

const SELECT = `
select c.seq, c.entity, c.entity_id, c.updated_at, c.payload, c.device_id
from accounts a
left join lateral (
  select * from changes where account_id = a.id and seq > $2 order by seq limit $3
) c on true
where a.id = $1
order by c.seq`

const error = (status: number, code: string) => Response.json({ error: code }, { status })

function accountOf(request: Request): string | null {
  const key = parseKey(request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '')
  return key ? createHash('sha256').update(key).digest('hex') : null
}

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max

function isChange(value: unknown): value is Change {
  const c = value as Change
  return (
    typeof c === 'object' && c !== null && ENTITIES.includes(c.entity) && isText(c.id, 64) && isText(c.updatedAt, 64) &&
    // there is one settings record per account
    (c.entity !== 'settings' || c.id === 'settings') &&
    typeof c.data === 'object' && c.data !== null && !Array.isArray(c.data) &&
    JSON.stringify(c.data).length <= LIMITS.recordBytes
  )
}

function parseBody(text: string): SyncRequest | null {
  try {
    const body = JSON.parse(text) as SyncRequest
    const valid =
      Number.isSafeInteger(body.cursor) && body.cursor >= 0 && isText(body.device, 36) &&
      Array.isArray(body.changes) && body.changes.length <= LIMITS.changesPerRequest && body.changes.every(isChange)
    return valid ? body : null
  } catch {
    return null
  }
}

/** One statement may not touch a row twice: keep the newest version of each record. */
function deduplicate(changes: Change[]): Change[] {
  const latest = new Map<string, Change>()
  for (const c of changes) {
    const key = `${c.entity}:${c.id}`
    const other = latest.get(key)
    if (!other || c.updatedAt > other.updatedAt) latest.set(key, c)
  }
  return [...latest.values()]
}

const minuteOf = ({ now = Date.now }: Services) => Math.floor(now() / 60_000)

/** Stamps from a clock that runs ahead would win every later conflict. */
const ahead = (changes: Change[], now: number) =>
  changes.some((c) => /^\d{15}-/.test(c.updatedAt) && Number(c.updatedAt.slice(0, 15)) > now + LIMITS.clockSkewMs)

async function begin(request: Request, services: Services) {
  const { store, now = Date.now, allowIp } = services
  // set by Vercel; checked first, because it is the only check that costs nothing
  const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]
  if (allowIp && ip && !allowIp(ip, now())) return error(429, 'rate')
  const account = accountOf(request)
  if (!account) return error(401, 'key')
  const state = await store.begin(account, minuteOf(services))
  if (state.requests > LIMITS.requestsPerMinute) return error(429, 'rate')
  // blocked by the operator: answered from the change store, the database stays asleep
  if (state.blocked) return error(403, 'blocked')
  return { account, ...state }
}

/**
 * Last gate before the database. Unknown keys are rationed, and beyond that the database
 * is used in only so many five-minute windows a day, whoever asks. Its monthly compute
 * quota therefore cannot be used up from outside.
 */
async function admit({ store, now = Date.now }: Services, account: string, known: boolean): Promise<boolean> {
  const time = now()
  const day = Math.floor(time / 86_400_000)
  if (!known && (await store.stranger(day)) > LIMITS.strangersPerDay) return false
  return store.reserve(account, day, Math.floor(time / 300_000), LIMITS.databaseWindowsPerDay, LIMITS.accountWindowsPerDay)
}

export async function handleSync(request: Request, services: Services): Promise<Response> {
  const length = Number(request.headers.get('content-length') ?? 0)
  if (length > MAX_BODY) return error(413, 'size')
  const state = await begin(request, services)
  if (state instanceof Response) return state
  const text = await request.text()
  const body = text.length <= MAX_BODY ? parseBody(text) : null
  if (!body) return error(400, 'body')

  const { db, store } = services
  const { account, seq, rows } = state
  // a stored number proves the account too
  const known = state.known || seq !== null
  const changes = deduplicate(body.changes)
  const writes = changes.length > 0 || body.create === true

  // Nothing to send and nothing new: answer without waking the database.
  if (!writes && seq !== null && seq === body.cursor) return new Response(null, { status: 204 })

  const now = (services.now ?? Date.now)()
  if (ahead(changes, now)) return Response.json({ error: 'clock', now }, { status: 422 })

  const pushes = (entity: Change['entity']) => changes.some((c) => c.entity === entity)
  const bytes = changes.reduce((sum, c) => sum + JSON.stringify(c.data).length, 0)
  if (
    (rows.counters > LIMITS.counters && pushes('counter')) ||
    (rows.events > LIMITS.events && pushes('event')) ||
    (rows.categories > LIMITS.categories && pushes('category')) ||
    (bytes > 0 && (rows.bytes + bytes > LIMITS.accountBytes || state.totalBytes + bytes > LIMITS.totalBytes))
  ) {
    return error(413, 'limit')
  }

  if (!(await admit(services, account, known))) return error(429, 'daily')

  // While writing, the stored number is unknown; should the update below fail, devices ask Neon.
  if (writes) await store.forgetSeq(account)

  const [written = [], selected = []] = await db.transaction([
    { text: UPSERT, params: [account, body.create === true, body.device, JSON.stringify(changes)] },
    { text: SELECT, params: [account, body.cursor, LIMITS.changesPerRequest] },
  ])
  if (selected.length === 0) return error(404, 'account')

  const found = selected.filter((r) => r.seq !== null)
  const cursor = found.length ? Number(found.at(-1)!.seq) : body.cursor
  const more = found.length === LIMITS.changesPerRequest

  const added = (entity: string) => written.filter((r) => r.entity === entity && r.inserted).length
  const grown = written.reduce((sum, r) => sum + Number(r.delta ?? 0), 0)
  await store.finish(
    account,
    more ? null : cursor,
    { counters: added('counter'), events: added('event'), categories: added('category'), bytes: grown },
    minuteOf(services),
  )

  // Do not send back what this very request delivered.
  const sent = new Set(changes.map((c) => `${c.entity}:${c.id}:${c.updatedAt}`))
  const response: SyncResponse = {
    cursor,
    more,
    changes: found
      .filter((r) => !(r.device_id === body.device && sent.has(`${r.entity}:${r.entity_id}:${r.updated_at}`)))
      .map((r) => ({
        entity: r.entity as Change['entity'],
        id: r.entity_id as string,
        updatedAt: r.updated_at as string,
        data: r.payload as Record<string, unknown>,
      })),
  }
  return Response.json(response)
}

/** Deletes the account and all of its data. Deleting an unknown account succeeds as well. */
export async function handleDelete(request: Request, services: Services): Promise<Response> {
  const state = await begin(request, services)
  if (state instanceof Response) return state
  if (!(await admit(services, state.account, state.known || state.seq !== null))) return error(429, 'daily')
  await services.db.transaction([{ text: 'delete from accounts where id = $1', params: [state.account] }])
  await services.store.remove(state.account)
  return new Response(null, { status: 204 })
}
