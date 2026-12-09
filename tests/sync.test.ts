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
import type { SyncLogEntry } from '../src/domain/syncLog'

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
// a moment ahead, as another device's clock may be; the server refuses more than a few minutes
const later = `${String(Date.now() + 60_000).padStart(15, '0')}-0000-other`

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

  it('reports nothing when sending on leaving the app does not get out', async () => {
    await counter('A')
    await enableSync()
    const before = (await getSyncState())!
    await counter('B')
    offline = true
    await runSync('push', { keepalive: true })
    const after = (await getSyncState())!
    expect(after.error).toBeUndefined()
    expect(after.lastAttemptAt).toBe(before.lastAttemptAt)
    expect(await db.outbox.count()).toBe(1)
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
    await other(key, [remoteCounter('r', 'remote', '000000000000005-0000-other')], true)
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

describe('two devices on one account', () => {
  const stamped = (id: string, fields: Record<string, unknown>, base: Record<string, unknown>, changed: string[]): Change => ({
    entity: 'counter',
    id,
    updatedAt: later,
    data: {
      ...base,
      ...fields,
      id,
      updatedAt: later,
      fieldStamps: Object.fromEntries(Object.keys({ ...base, ...fields }).map((k) => [k, changed.includes(k) ? later : (base.updatedAt as string)])),
    },
  })
  const serverCounter = async (key: string, id: string) =>
    (await other(key)).changes.find((c) => c.entity === 'counter' && c.id === id)!.data

  it('keeps a rename from one device and a new colour from the other', async () => {
    const id = await counter('Calls')
    await enableSync()
    const { key } = (await getSyncState())!
    await runSync('push')
    const created = (await db.counters.get(id))!
    await repo.updateCounter(id, { color: '#000000' })
    await runSync('push')
    await other(key, [stamped(id, { name: 'Meetings' }, created as never, ['name'])])

    await runSync('pull')
    expect(await db.counters.get(id)).toMatchObject({ name: 'Meetings', color: '#000000' })
    await runSync('push')
    expect(await serverCounter(key, id)).toMatchObject({ name: 'Meetings', color: '#000000' })
  })

  it('does not undo a rename elsewhere when sorting', async () => {
    const a = await counter('A')
    const b = await counter('B')
    await enableSync()
    const { key } = (await getSyncState())!
    await runSync('push')
    const created = (await db.counters.get(a))!
    await repo.reorderCounters([b, a])
    await runSync('push')
    await other(key, [stamped(a, { name: 'A renamed' }, created as never, ['name'])])

    await runSync('pull')
    const after = (await db.counters.get(a))!
    expect(after.name).toBe('A renamed')
    expect(after.order).toBeGreaterThan((await db.counters.get(b))!.order)
  })

  it('brings a counter back when it was deleted for good but counted on elsewhere', async () => {
    const id = await counter('Calls')
    await repo.updateCounter(id, { archived: true })
    await enableSync()
    const { key } = (await getSyncState())!
    await repo.purgeCounter(id)
    await runSync('push')
    expect((await db.counters.get(id))!.deleted).toBe(true)

    await other(key, [
      { entity: 'event', id: 'e1', updatedAt: later, data: { id: 'e1', counterId: id, at: '2026-12-08T10:00:00+01:00', delta: 1, createdAt: later, updatedAt: later } },
    ])
    await runSync('pull')
    expect(await db.counters.get(id)).toMatchObject({ deleted: false, archived: true, name: 'Restored counter' })
    expect(await db.events.get('e1')).toMatchObject({ delta: 1 })
    await runSync('push')
    expect(await serverCounter(key, id)).toMatchObject({ deleted: false, archived: true })
  })

  it('keeps counts made on both devices', async () => {
    const id = await counter('Calls')
    await enableSync()
    const { key } = (await getSyncState())!
    await repo.count(id)
    await runSync('push')
    await other(key, [
      { entity: 'event', id: 'e2', updatedAt: later, data: { id: 'e2', counterId: id, at: '2026-12-08T10:00:00+01:00', delta: 1, createdAt: later, updatedAt: later } },
    ])
    await repo.count(id)
    await runSync('pull')
    await runSync('push')
    expect((await db.events.toArray()).filter((e) => !e.deleted)).toHaveLength(3)
  })
})

describe('a clock that ran ahead', () => {
  it('restamps waiting changes once the clock is right again, and only then', async () => {
    const id = await counter('Calls')
    await enableSync()
    const { key } = (await getSyncState())!
    // changes made while the clock was a day ahead
    const ahead = `${String(Date.now() + 86_400_000).padStart(15, '0')}-0000-mine`
    await db.meta.put({ key: 'hlc', value: ahead })
    await repo.updateCounter(id, { name: 'Ahead' })
    expect((await db.counters.get(id))!.updatedAt > ahead).toBe(true)

    await runSync('push')
    const stored = (await other(key)).changes.find((c) => c.id === id)!
    expect(stored.data.name).toBe('Ahead')
    expect(stored.updatedAt < ahead).toBe(true)
    expect((await getSyncState())!.error).toBeUndefined()
    expect(await db.outbox.count()).toBe(0)
  })

  it('reports the clock when it still runs ahead', async () => {
    const id = await counter('Calls')
    await enableSync()
    // only this device runs ahead, not the server
    const real = Date.now.bind(Date)
    services.now = real
    vi.spyOn(Date, 'now').mockImplementation(() => real() + 86_400_000)
    await repo.updateCounter(id, { name: 'Ahead' })
    await runSync('push')
    vi.restoreAllMocks()
    expect((await getSyncState())!.error).toBe('clock')
  })
})

describe('records from other devices', () => {
  it('skips broken ones instead of showing them', async () => {
    const id = await counter('Calls')
    await enableSync()
    const { key } = (await getSyncState())!
    const broken = remoteCounter(id, 'Broken', later)
    broken.data.color = 'url(https://example.invalid/beacon)'
    await other(key, [broken, remoteCounter('fine', 'Fine', later)])
    await runSync('pull')
    expect(await names()).toEqual(['Calls', 'Fine'])
  })
})

describe('overview of recent syncs', () => {
  it('records what went out and what came in, and leaves out syncs that exchanged nothing', async () => {
    const id = await counter('Calls')
    await enableSync()
    const { key } = (await getSyncState())!
    await repo.count(id)
    await runSync('push')
    await other(key, [
      { entity: 'event', id: 'e9', updatedAt: later, data: { id: 'e9', counterId: id, at: '2026-12-08T10:00:00+01:00', delta: 1, createdAt: later, updatedAt: later } },
    ])
    await runSync('pull')
    await runSync('pull')

    const log = (await db.meta.get('syncLog'))!.value as SyncLogEntry[]
    expect(log).toHaveLength(3)
    expect(log[0]!.received).toEqual({ counts: { event: { added: 1 } }, byCounter: { [id]: 1 } })
    expect(log[1]!.sent).toEqual({ counts: { event: { added: 1 } }, byCounter: { [id]: 1 } })
    expect(log[2]!.sent.counts).toEqual({ counter: { added: 1 } })
  })
})

