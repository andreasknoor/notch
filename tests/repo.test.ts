import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db'
import * as repo from '../src/db/repo'
import { dayTotals, periodTotal } from '../src/domain/aggregate'
import { localDayKey } from '../src/domain/time'

const today = () => localDayKey(new Date())
const total = async (id: string) => periodTotal(dayTotals(await db.events.toArray()), id, 'day', today())
const newCounter = (step = 1, categoryId?: string) =>
  repo.createCounter({ name: 'Interviews', color: '#2563EB', step, categoryId })

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('repository', () => {
  it('counts by step, decrements by one and never below zero', async () => {
    const id = await newCounter(3)
    await repo.decrement(id)
    expect(await db.events.count()).toBe(0)
    await repo.count(id)
    await repo.decrement(id)
    expect(await total(id)).toBe(2)
  })

  it('undo removes the last recorded count, leaving a deletion marker', async () => {
    const id = await newCounter()
    await repo.count(id)
    await repo.backdate(id, new Date(2020, 0, 1), 1)
    await repo.undo(id)
    expect(await total(id)).toBe(1)
    expect(await db.events.count()).toBe(2)
  })

  it('stamps every change with a growing HLC', async () => {
    const id = await newCounter()
    const before = (await db.counters.get(id))!.updatedAt
    await repo.updateCounter(id, { archived: true })
    expect((await db.counters.get(id))!.updatedAt > before).toBe(true)
  })

  it('purges only archived counters and strips their content', async () => {
    const id = await newCounter()
    await repo.backdate(id, new Date(), 1, 'secret')
    await repo.purgeCounter(id)
    expect((await db.counters.get(id))!.deleted).toBeUndefined()
    await repo.updateCounter(id, { archived: true })
    await repo.purgeCounter(id)
    expect(await db.counters.get(id)).toMatchObject({ deleted: true, name: '' })
    const [event] = await db.events.toArray()
    expect(event).toMatchObject({ deleted: true })
    expect(event!.note).toBeUndefined()
  })

  it('stores a trimmed note with a count, and none when it is blank', async () => {
    const id = await newCounter()
    await repo.count(id, undefined, '  great call  ')
    await repo.count(id, undefined, '   ')
    const notes = (await db.events.toArray()).map((e) => e.note)
    expect(notes).toContain('great call')
    expect(notes.filter((n) => n === undefined)).toHaveLength(1)
  })

  it('moves counters to "no category" when their category is deleted', async () => {
    const categoryId = await repo.createCategory('Work')
    const id = await newCounter(1, categoryId)
    await repo.deleteCategory((await db.categories.get(categoryId))!)
    expect((await db.counters.get(id))!.categoryId).toBeUndefined()
  })
})

describe('reset', () => {
  it('archives the old counter with its counts and starts an identical one at zero', async () => {
    const id = await repo.createCounter({ name: 'Calls', description: 'long ones', color: '#2563EB', step: 2, goal: { period: 'week', target: 5 } })
    await repo.count(id)
    const next = (await repo.resetCounter(id, 'Calls (until today)'))!
    const [old, fresh] = await db.counters.bulkGet([id, next])
    expect(old).toMatchObject({ name: 'Calls (until today)', archived: true })
    expect(fresh).toMatchObject({ name: 'Calls', description: 'long ones', step: 2, goal: { period: 'week', target: 5 }, archived: false, order: old!.order })
    expect(await total(id)).toBe(2)
    expect(await total(next)).toBe(0)
  })
})

describe('field stamps', () => {
  it('saving the whole form stamps only what changed and queues nothing when nothing did', async () => {
    const id = await repo.createCounter({ name: 'Calls', color: '#2563EB', step: 1 })
    const before = (await db.counters.get(id))!
    await repo.updateCounter(id, { name: 'Meetings', color: '#2563EB', step: 1 })
    const after = (await db.counters.get(id))!
    expect(after.fieldStamps!.name).toBe(after.updatedAt)
    expect(after.fieldStamps!.color).toBe(before.updatedAt)

    await repo.updateCounter(id, { name: 'Meetings' })
    expect((await db.counters.get(id))!.updatedAt).toBe(after.updatedAt)
  })
})

