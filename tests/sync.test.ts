/** The app side of sync against the real API (embedded Postgres, in-memory change store). */
import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleDelete, handleSync, type Services } from '../server/handler'
import { memoryStore } from '../server/memoryStore'
import { pgliteDatabase } from '../server/pglite'
import type { Database } from '../server/types'
import { db } from '../src/db/db'
import * as repo from '../src/db/repo'
import type { Change, SyncResponse } from '../src/domain/protocol'
import { generateKey } from '../src/domain/syncKey'
import { connect, disconnect, enableSync, renewKey } from '../src/sync/account'
import { getSyncState, runSync } from '../src/sync/engine'

let database: Database
let services: Services
let offline = false

beforeAll(async () => {
  database = await pgliteDatabase()
}, 30_000)

const serve = (url: string, init: RequestInit) => {
  const request = new Request(new URL(url, 'http://test'), init)
  return request.method === 'DELETE' ? handleDelete(request, services) : handleSync(request, services)
}

beforeEach(async () => {
  services = { db: database, store: memoryStore() }
  offline = false
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (offline) throw new TypeError('offline')
    return serve(url, init)
  })
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => vi.unstubAllGlobals())

/** Another device, speaking the protocol directly. */
async function other(key: string, changes: Change[] = [], create = false) {
  const response = await serve('/api/sync', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}` },
    body: JSON.stringify({ device: 'other', cursor: 0, changes, create }),
  })
  return { status: response.status, ...(response.status === 200 ? ((await response.json()) as SyncResponse) : { changes: [] }) }
}

const counter = (name: string) => repo.createCounter({ name, color: '#2563EB', step: 1 })
const names = async () => (await db.counters.toArray()).filter((c) => !c.deleted).map((c) => c.name).sort()
const remoteCounter = (id: string, name: string, updatedAt: string): Change => ({
  entity: 'counter',
  id,
  updatedAt,
  data: { id, name, color: '#2563EB', step: 1, order: 0, archived: false, updatedAt },
})
const later = '999999999999999-0000-other'

describe('sync from the app', () => {
  it('keeps no outbox while sync is off', async () => {
    await counter('A')
    expect(await db.outbox.count()).toBe(0)
  })

  it('uploads everything when turned on, but never the sample data', async () => {
    const id = await counter('A')
    await repo.count(id)
    await db.counters.add({ id: 'demo-counter-1', name: 'Sample', color: '#000', step: 1, order: 9, archived: false, updatedAt: '1' })
    await repo.count('demo-counter-1')
    await enableSync()
    await repo.count('demo-counter-1')
    const state = (await getSyncState())!
    expect(state.error).toBeUndefined()
    expect(await db.outbox.count()).toBe(0)
    const server = await other(state.key)
    expect(server.changes.map((c) => c.entity).sort()).toEqual(['counter', 'event'])
  })

  it('keeps changes in the outbox while offline and sends them later', async () => {
    offline = true
    await counter('A')
    await enableSync()
    expect((await getSyncState())!).toMatchObject({ error: 'offline', create: true })
    expect(await db.outbox.count()).toBe(1)
    offline = false
    await runSync('push')
    expect((await getSyncState())!).toMatchObject({ error: undefined, create: false })
    expect(await db.outbox.count()).toBe(0)
  })

  it('merges remote changes, the newer one winning, and orders later edits after them', async () => {
    const id = await counter('local')
    await enableSync()
    const { key } = (await getSyncState())!
    await other(key, [remoteCounter(id, 'renamed elsewhere', later), remoteCounter('x', 'new elsewhere', later)])
    await runSync('pull')
    expect(await names()).toEqual(['new elsewhere', 'renamed elsewhere'])
    await repo.updateCounter(id, { name: 'edited here' })
    expect((await db.counters.get(id))!.updatedAt > later).toBe(true)
  })

  it('connects by merging or by discarding local data', async () => {
    const key = generateKey()
    await other(key, [remoteCounter('r', 'remote', '5')], true)
    await counter('local')
    await connect(key, 'merge')
    expect(await names()).toEqual(['local', 'remote'])
    expect((await other(key)).changes).toHaveLength(2)

    await disconnect(false)
    await counter('only here')
    await connect(key, 'discard')
    expect(await names()).toEqual(['local', 'remote'])
  })

  it('changes nothing when the key is unknown or the server unreachable', async () => {
    await counter('local')
    await expect(connect(generateKey(), 'discard')).rejects.toMatchObject({ code: 'gone' })
    offline = true
    await expect(connect(generateKey(), 'discard')).rejects.toMatchObject({ code: 'offline' })
    expect(await names()).toEqual(['local'])
    expect(await getSyncState()).toBeUndefined()
  })

  it('renews the key: new account with the data, old one gone', async () => {
    await counter('A')
    await enableSync()
    const before = (await getSyncState())!.key
    await renewKey()
    const after = (await getSyncState())!.key
    expect(after).not.toBe(before)
    expect((await other(before)).status).toBe(404)
    expect((await other(after)).changes).toHaveLength(1)
  })

  it('stops syncing when the account is gone and keeps the local data', async () => {
    await counter('A')
    await enableSync()
    const { key } = (await getSyncState())!
    await serve('/api/sync', { method: 'DELETE', headers: { authorization: `Bearer ${key}` } })
    await runSync('pull')
    expect((await getSyncState())!.error).toBe('gone')
    expect(await names()).toEqual(['A'])
  })

  it('ends sync with or without deleting the server data', async () => {
    await enableSync()
    const first = (await getSyncState())!.key
    await disconnect(false)
    expect((await other(first)).status).not.toBe(404)
    await enableSync()
    const second = (await getSyncState())!.key
    offline = true
    await expect(disconnect(true)).rejects.toMatchObject({ code: 'offline' })
    expect(await getSyncState()).toBeDefined()
    offline = false
    await disconnect(true)
    expect((await other(second)).status).toBe(404)
  })
})
