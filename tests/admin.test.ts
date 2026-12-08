import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { listAccounts, removeAccount } from '../server/admin/accounts'
import { mayAccess } from '../server/admin/devAdmin'
import { handleDelete, handleSync, type Services } from '../server/handler'
import { memoryStore } from '../server/memoryStore'
import { pgliteDatabase } from '../server/pglite'
import type { Database } from '../server/types'
import type { Change } from '../src/domain/protocol'
import { accountId, generateKey } from '../src/domain/syncKey'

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

const idOf = (key: string) => createHash('sha256').update(key).digest('hex')
const record = (entity: Change['entity'], id: string, deleted = false): Change => ({
  entity,
  id,
  updatedAt: '1',
  data: { id, updatedAt: '1', ...(deleted && { deleted }) },
})

function request(services: Services, key: string, method: 'POST' | 'DELETE', body?: object) {
  const r = new Request('http://test/api/sync', { method, headers: { authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) })
  return method === 'POST' ? handleSync(r, services) : handleDelete(r, services)
}
const push = (services: Services, key: string, changes: Change[] = [], create = false, cursor = 0) =>
  request(services, key, 'POST', { device: 'phone', cursor, changes, create })

describe('account administration', () => {
  it('lists accounts with their size and last request, without their content', async () => {
    let time = Date.UTC(2027, 0, 1)
    const services: Services = { db: database, store: memoryStore(), now: () => time }
    const key = generateKey()
    const changes = [record('counter', 'c1'), record('event', 'e1'), record('event', 'e2', true)]
    const { cursor } = (await (await push(services, key, changes, true)).json()) as { cursor: number }
    // a later request that finds nothing new never reaches the database, but counts as use
    time = Date.now() + 86_400_000
    const before = transactions
    expect((await push(services, key, [], false, cursor)).status).toBe(204)
    expect(transactions).toBe(before)

    const account = (await listAccounts(database, services.store)).find((a) => a.id === idOf(key))!
    expect(account).toMatchObject({ blocked: false, exists: true, devices: 1, counters: 1, events: 1 })
    expect(account.bytes).toBeGreaterThan(0)
    expect(Date.parse(account.lastSeenAt!)).toBe(Math.floor(time / 60_000) * 60_000)
    expect(account.id.startsWith(await accountId(key))).toBe(true)
  })

  it('refuses a blocked account without touching the database', async () => {
    const services: Services = { db: database, store: memoryStore() }
    const key = generateKey()
    await push(services, key, [record('counter', 'c1')], true)
    await services.store.block(idOf(key))
    const before = transactions
    const sync = await push(services, key, [record('counter', 'c2')])
    expect(sync.status).toBe(403)
    expect(await sync.json()).toEqual({ error: 'blocked' })
    expect((await request(services, key, 'DELETE')).status).toBe(403)
    expect(transactions).toBe(before)
    await services.store.unblock(idOf(key))
    expect((await push(services, key)).status).toBe(200)
  })

  it('deletes all data and keeps a block', async () => {
    const services: Services = { db: database, store: memoryStore() }
    const key = generateKey()
    const id = idOf(key)
    await push(services, key, [record('counter', 'c1')], true)
    await services.store.block(id)
    await removeAccount(database, services.store, id)
    expect((await listAccounts(database, services.store)).find((a) => a.id === id)).toMatchObject({ blocked: true, exists: false })
    await services.store.unblock(id)
    expect((await listAccounts(database, services.store)).find((a) => a.id === id)).toBeUndefined()
    // the device learns that the account is gone
    expect((await push(services, key)).status).toBe(404)
  })

  it('admits requests from this machine and this page only', () => {
    const ask = (headers: Record<string, string>, remoteAddress = '127.0.0.1', api = true) =>
      mayAccess({ headers, socket: { remoteAddress } as never }, api)
    const own = { host: 'localhost:5174', 'x-notch-admin': '1' }
    expect(ask(own)).toBe(true)
    expect(ask({ ...own, origin: 'http://localhost:5174' }, '::1')).toBe(true)
    expect(ask({ host: 'localhost:5174' }, '127.0.0.1', false)).toBe(true)
    expect(ask(own, '192.168.1.20')).toBe(false)
    expect(ask({ ...own, host: 'attacker.example' })).toBe(false)
    expect(ask({ ...own, origin: 'http://localhost:3000' })).toBe(false)
    expect(ask({ host: 'localhost:5174' })).toBe(false)
  })
})
