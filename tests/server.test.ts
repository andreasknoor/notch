import { beforeAll, describe, expect, it } from 'vitest'
import { handleDelete, handleSync, type Services } from '../server/handler'
import { memoryStore } from '../server/memoryStore'
import { pgliteDatabase } from '../server/pglite'
import type { Database } from '../server/types'
import { ipThrottle } from '../server/throttle'
import { LIMITS, type Change, type SyncResponse } from '../src/domain/protocol'
import { generateKey } from '../src/domain/syncKey'

let database: Database
let transactions = 0
beforeAll(async () => {
  const pg = await pgliteDatabase()
  database = {
    transaction: (statements) => {
      transactions++
      return pg.transaction(statements)
    },
  }
}, 30_000)

const fresh = (): Services => ({ db: database, store: memoryStore() })
const change = (id: string, updatedAt: string, name = id, entity: Change['entity'] = 'counter'): Change => ({
  entity,
  id,
  updatedAt,
  data: { id, name, updatedAt },
})

function client(services: Services, key = generateKey()) {
  const request = (method: string, body?: unknown) =>
    new Request('http://test/api/sync', { method, headers: { authorization: `Bearer ${key}` }, body: body ? JSON.stringify(body) : undefined })
  return {
    key,
    async sync(device: string, cursor: number, changes: Change[] = [], create = false) {
      const response = await handleSync(request('POST', { device, cursor, changes, create }), services)
      const body = response.status === 200 ? ((await response.json()) as SyncResponse) : undefined
      return { status: response.status, ...body! }
    },
    delete: () => handleDelete(request('DELETE'), services),
  }
}

describe('sync API', () => {
  it('passes changes from one device to another without echoing them', async () => {
    const account = client(fresh())
    const first = await account.sync('a', 0, [change('c1', '1'), change('c2', '1')], true)
    expect(first).toMatchObject({ status: 200, changes: [], more: false })
    expect(first.cursor).toBeGreaterThan(0)
    const other = await account.sync('b', 0)
    expect(other.changes.map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(other.cursor).toBe(first.cursor)
  })

  it('lets the newer change win and delivers updates again', async () => {
    const account = client(fresh())
    const start = await account.sync('a', 0, [change('c1', '5', 'new')], true)
    // an older edit from another device loses and receives the newer version
    const stale = await account.sync('b', 0, [change('c1', '3', 'old')])
    expect(stale.changes).toMatchObject([{ id: 'c1', data: { name: 'new' } }])
    const update = await account.sync('b', stale.cursor, [change('c1', '9', 'newest')])
    expect(update.cursor).toBeGreaterThan(start.cursor)
    const seen = await account.sync('a', start.cursor)
    expect(seen.changes).toMatchObject([{ data: { name: 'newest' } }])
  })

  it('answers "nothing changed" without touching the database', async () => {
    const account = client(fresh())
    const { cursor } = await account.sync('a', 0, [change('c1', '1')], true)
    const before = transactions
    expect((await account.sync('a', cursor)).status).toBe(204)
    expect((await account.sync('b', cursor)).status).toBe(204)
    expect(transactions).toBe(before)
    expect((await account.sync('b', 0)).status).toBe(200)
    expect(transactions).toBe(before + 1)
  })

  it('does not create accounts for unknown keys', async () => {
    const services = fresh()
    const typo = client(services)
    expect((await typo.sync('a', 0)).status).toBe(404)
    expect((await typo.sync('a', 0, [change('c1', '1')])).status).toBe(404)
    expect((await typo.sync('a', 0)).status).toBe(404)
  })

  it('deletes an account with all of its data', async () => {
    const account = client(fresh())
    const { cursor } = await account.sync('a', 0, [change('c1', '1')], true)
    expect((await account.delete()).status).toBe(204)
    expect((await account.sync('b', cursor)).status).toBe(404)
    const rows = await database.transaction([{ text: 'select count(*)::int as n from changes where entity_id = $1 and updated_at = $2', params: ['c1', 'zzz'] }])
    expect(rows[0]).toEqual([{ n: 0 }])
  })

  it('keeps accounts apart', async () => {
    const services = fresh()
    await client(services).sync('a', 0, [change('c1', '1')], true)
    const other = client(services)
    expect((await other.sync('b', 0, [], true)).changes).toEqual([])
  })

  it('copes with duplicates in one request', async () => {
    const account = client(fresh())
    await account.sync('a', 0, [change('c1', '1', 'old'), change('c1', '2', 'new')], true)
    expect((await account.sync('b', 0)).changes).toMatchObject([{ data: { name: 'new' } }])
  })

  it('pages through large accounts', async () => {
    const account = client(fresh())
    const events = (from: number) => Array.from({ length: 3000 }, (_, i) => change(`e${from + i}`, '1', 'e', 'event'))
    await account.sync('a', 0, events(0), true)
    await account.sync('a', 0, events(3000))
    const page = await account.sync('b', 0)
    expect(page).toMatchObject({ more: true })
    const rest = await account.sync('b', page.cursor)
    expect(page.changes.length + rest.changes.length).toBe(6000)
    expect(rest.more).toBe(false)
  }, 30_000)

  it('rejects bad keys, bad bodies and too many requests', async () => {
    const services = fresh()
    expect((await client(services, 'nonsense').sync('a', 0)).status).toBe(401)
    const account = client(services)
    expect((await account.sync('a', -1)).status).toBe(400)
    expect((await account.sync('a', 0, [{ ...change('c1', '1'), entity: 'x' as Change['entity'] }])).status).toBe(400)
    expect((await account.sync('a', 0, [change('c1', '1', 'x'.repeat(5000))])).status).toBe(400)
    let status = 0
    for (let i = 0; i < 61; i++) status = (await account.sync('a', 0)).status
    expect(status).toBe(429)
  })
})

describe('abuse limits', () => {
  const DAY = 86_400_000
  const clock = (services: Services) => {
    const time = { now: 100 * DAY }
    services.now = () => time.now
    return time
  }

  it('rations unknown keys per day without hurting existing accounts', async () => {
    const services = fresh()
    const time = clock(services)
    const mine = client(services)
    const { cursor } = await mine.sync('a', 0, [change('c1', '1')], true)

    for (let i = 1; i < LIMITS.strangersPerDay; i++) expect((await client(services).sync('x', 0)).status).toBe(404)
    const before = transactions
    expect((await client(services).sync('x', 0)).status).toBe(429)
    expect((await client(services).sync('x', 0, [], true)).status).toBe(429)
    expect((await client(services).delete()).status).toBe(429)
    expect(transactions).toBe(before)

    expect((await mine.sync('b', 0)).status).toBe(200)
    expect((await mine.sync('a', cursor)).status).toBe(204)
    expect((await mine.sync('a', cursor, [change('c2', '2')])).status).toBe(200)

    time.now += DAY
    expect((await client(services).sync('x', 0, [], true)).status).toBe(200)
  })

  it('never uses the database in more than a fixed number of windows a day', async () => {
    const services = fresh()
    const time = clock(services)
    // enough accounts that none reaches its own limit
    const accounts = Array.from({ length: Math.ceil(LIMITS.databaseWindowsPerDay / (LIMITS.accountWindowsPerDay - 1)) + 1 }, () => client(services))
    for (const account of accounts) await account.sync('a', 0, [change('c1', '1')], true)
    for (let i = 1; i < LIMITS.databaseWindowsPerDay; i++) {
      time.now += 300_000
      expect((await accounts[i % accounts.length]!.sync('b', 0)).status).toBe(200)
    }
    time.now += 300_000
    const before = transactions
    expect((await accounts[0]!.sync('b', 0)).status).toBe(429)
    expect(transactions).toBe(before)
    time.now += DAY
    expect((await accounts[0]!.sync('b', 0)).status).toBe(200)
  })

  it('limits the windows of one account so it cannot take all of them', async () => {
    const services = fresh()
    const time = clock(services)
    const greedy = client(services)
    const other = client(services)
    await greedy.sync('a', 0, [change('c1', '1')], true)
    await other.sync('a', 0, [change('c1', '1')], true)
    for (let i = 1; i < LIMITS.accountWindowsPerDay; i++) {
      time.now += 300_000
      expect((await greedy.sync('b', 0)).status).toBe(200)
    }
    // the current window stays usable, the next one does not
    expect((await greedy.sync('b', 0)).status).toBe(200)
    time.now += 300_000
    expect((await greedy.sync('b', 0)).status).toBe(429)
    expect((await other.sync('b', 0)).status).toBe(200)
  })

  it('caps the stored bytes per account and in total, and frees them on deletion', async () => {
    const services = fresh()
    const big = (i: number, entity: Change['entity'] = 'category'): Change => ({ entity, id: `${entity}${i}`, updatedAt: '1', data: { text: 'x'.repeat(3_900) } })
    const account = client(services)
    await account.sync('a', 0, [big(0)], true)
    const state = await services.store.begin('', 0)
    expect(state.totalBytes).toBeGreaterThan(3_900)

    // a stored total close to the cap refuses more, but not a request without changes
    await services.store.finish('fill', null, { counters: 0, events: 0, categories: 0, bytes: LIMITS.totalBytes - 5_000 }, 0)
    expect((await account.sync('a', 0, [big(1), big(2)])).status).toBe(413)
    expect((await account.sync('a', 0)).status).toBe(200)
    await services.store.remove('fill')
    expect((await account.sync('a', 0, [big(1), big(2)])).status).toBe(200)

    expect((await account.delete()).status).toBe(204)
    expect((await services.store.begin('', 0)).totalBytes).toBe(0)
  })

  it('caps categories and allows one settings record only', async () => {
    const services = fresh()
    const account = client(services)
    const categories = Array.from({ length: LIMITS.categories + 1 }, (_, i) => change(`k${i}`, '1', 'x', 'category'))
    expect((await account.sync('a', 0, categories, true)).status).toBe(200)
    expect((await account.sync('a', 0, [change('k-more', '1', 'x', 'category')])).status).toBe(413)
    expect((await account.sync('a', 0, [change('other', '1', 'x', 'settings')])).status).toBe(400)
    expect((await account.sync('a', 0, [change('settings', '1', 'x', 'settings')])).status).toBe(200)
  })

  it('refuses stamps from a clock that runs ahead and tells the server time', async () => {
    const services = fresh()
    const time = clock(services)
    const account = client(services)
    const stamp = (millis: number) => `${String(millis).padStart(15, '0')}-0000-device`
    expect((await account.sync('a', 0, [change('c1', stamp(time.now + 60_000))], true)).status).toBe(200)
    const before = transactions
    const response = await handleSync(
      new Request('http://test/api/sync', {
        method: 'POST',
        headers: { authorization: `Bearer ${account.key}` },
        body: JSON.stringify({ device: 'a', cursor: 0, changes: [change('c2', stamp(time.now + 3_600_000))] }),
      }),
      services,
    )
    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({ error: 'clock', now: time.now })
    expect(transactions).toBe(before)
  })

  it('brakes a flood from one address before any store is asked', async () => {
    const services = { ...fresh(), allowIp: ipThrottle(2), now: () => 0 }
    const request = () => new Request('http://test/api/sync', { method: 'POST', headers: { 'x-real-ip': '203.0.113.7' } })
    const statuses = []
    for (let i = 0; i < 3; i++) statuses.push((await handleSync(request(), services)).status)
    expect(statuses).toEqual([401, 401, 429])
  })
})
