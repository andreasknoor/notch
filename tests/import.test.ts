import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db'
import * as repo from '../src/db/repo'
import { createBackup, parseBackup } from '../src/domain/backup'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

const counter = (name: string) => repo.createCounter({ name, color: '#2563EB', step: 1 })

async function backupText() {
  const data = {
    categories: await db.categories.toArray(),
    counters: await db.counters.toArray(),
    events: await db.events.toArray(),
    settings: { lang: 'en' as const, theme: 'dark' as const, weekStart: 1 as const },
  }
  return JSON.stringify(createBackup(data, new Date()))
}

const names = async () => (await db.counters.toArray()).filter((c) => !c.deleted).map((c) => c.name).sort()

describe('backup import', () => {
  it('restores everything on an empty device, including language and theme', async () => {
    await repo.createCategory('Work')
    const id = await counter('Calls')
    await repo.count(id)
    await repo.backdate(id, new Date(2026, 0, 5, 9), 1, 'note')
    const text = await backupText()
    await Promise.all(db.tables.map((t) => t.clear()))

    expect(await repo.importBackup(parseBackup(text)!)).toBe(4)
    expect(await names()).toEqual(['Calls'])
    expect(await db.events.count()).toBe(2)
    expect((await db.meta.get('settings'))!.value).toMatchObject({ lang: 'en', theme: 'dark' })
  })

  it('merges by ID and never rolls back newer changes or deletions', async () => {
    const kept = await counter('Old name')
    await repo.count(kept)
    const text = await backupText()
    await repo.updateCounter(kept, { name: 'New name' })
    await repo.undo(kept)
    await counter('Added later')

    expect(await repo.importBackup(parseBackup(text)!)).toBe(0)
    expect(await names()).toEqual(['Added later', 'New name'])
    expect((await db.events.toArray())[0]!.deleted).toBe(true)
  })

  it('queues imported records for sync, each with its own timestamp', async () => {
    await counter('A')
    await counter('B')
    const text = await backupText()
    await Promise.all(db.tables.map((t) => t.clear()))
    await db.meta.put({ key: 'sync', value: { key: 'x', cursor: 0 } })

    await repo.importBackup(parseBackup(text)!)
    const entries = (await db.outbox.toArray()).filter((e) => e.entity === 'counter')
    const stored = await db.counters.toArray()
    expect(entries.map((e) => e.updatedAt).sort()).toEqual(stored.map((c) => c.updatedAt).sort())
  })

  it('rejects anything that is not a complete, valid backup', async () => {
    await counter('A')
    const good = JSON.parse(await backupText())
    const broken = (change: (file: typeof good) => void) => {
      const copy = structuredClone(good)
      change(copy)
      return parseBackup(JSON.stringify(copy))
    }
    expect(parseBackup('not json')).toBeNull()
    expect(parseBackup('{"app":"other","version":1}')).toBeNull()
    expect(broken((f) => (f.version = 2))).toBeNull()
    expect(broken((f) => (f.counters[0].color = 'url(x)'))).toBeNull()
    expect(broken((f) => (f.counters[0].updatedAt = 'tomorrow'))).toBeNull()
    expect(broken((f) => (f.counters[0].name = 'x'.repeat(5000)))).toBeNull()
    expect(broken((f) => delete f.events)).toBeNull()
    expect(parseBackup(JSON.stringify(good))).not.toBeNull()
  })
})

describe('sorting categories', () => {
  it('changes their order and leaves unmoved ones untouched', async () => {
    const a = await repo.createCategory('a')
    const b = await repo.createCategory('b')
    const c = await repo.createCategory('c')
    const before = (await db.categories.get(a))!.updatedAt
    await repo.reorderCategories([a, c, b])
    expect((await db.categories.toArray()).sort((x, y) => x.order - y.order).map((x) => x.name)).toEqual(['a', 'c', 'b'])
    expect((await db.categories.get(a))!.updatedAt).toBe(before)
  })
})

describe('sorting counters', () => {
  const order = async () => (await db.counters.toArray()).sort((a, b) => a.order - b.order).map((c) => c.name)

  it('moves only the listed counters and writes only moved ones', async () => {
    const [a, b, c] = [await counter('a'), await counter('b'), await counter('c')]
    await counter('d')
    const before = (await db.counters.get(a))!.updatedAt
    await repo.reorderCounters([a, c, b])
    expect(await order()).toEqual(['a', 'c', 'b', 'd'])
    expect((await db.counters.get(a))!.updatedAt).toBe(before)
  })

  it('copes with equal order numbers from two devices', async () => {
    const [a, b] = [await counter('a'), await counter('b')]
    await db.counters.update(b, { order: 0 })
    await repo.reorderCounters([b, a])
    expect(await order()).toEqual(['b', 'a'])
  })
})
