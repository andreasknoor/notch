/** All writes go through here: each one is atomic and stamps `updatedAt` with the HLC. */
import { lastRecorded, dayTotals, dayValue } from '../domain/aggregate'
import { nextHlc } from '../domain/hlc'
import { dayKeyOf, toLocalIso } from '../domain/time'
import type { Category, Counter, CountEvent, Settings } from '../domain/types'
import { db } from './db'
import { notifyLocalChange, track } from './outbox'

async function stamp(): Promise<string> {
  let node = (await db.meta.get('node'))?.value as string | undefined
  if (!node) {
    node = crypto.randomUUID().slice(0, 8)
    await db.meta.put({ key: 'node', value: node })
  }
  const last = (await db.meta.get('hlc'))?.value as string | undefined
  const next = nextHlc(last, node, Date.now())
  await db.meta.put({ key: 'hlc', value: next })
  return next
}

async function write<T>(fn: () => Promise<T>): Promise<T> {
  const result = await db.transaction('rw', db.categories, db.counters, db.events, db.meta, db.outbox, fn)
  notifyLocalChange()
  return result
}

const nextOrder = (items: { order: number }[]) => items.reduce((max, i) => Math.max(max, i.order + 1), 0)

// Counters

export type CounterInput = Pick<Counter, 'name' | 'color' | 'categoryId' | 'step' | 'goal'>

export const createCounter = (input: CounterInput) =>
  write(async () => {
    const id = crypto.randomUUID()
    const order = nextOrder(await db.counters.toArray())
    const updatedAt = await stamp()
    await db.counters.add({ ...input, id, order, archived: false, updatedAt })
    await track('counter', [id], updatedAt)
    return id
  })

export const updateCounter = (id: string, changes: Partial<CounterInput & { archived: boolean }>) =>
  write(async () => {
    const updatedAt = await stamp()
    await db.counters.update(id, { ...changes, updatedAt })
    await track('counter', [id], updatedAt)
  })

/** Permanent deletion from the archive: only content-free deletion markers remain. */
export const purgeCounter = (id: string) =>
  write(async () => {
    const counter = await db.counters.get(id)
    if (!counter?.archived) return
    const updatedAt = await stamp()
    await db.counters.put({ ...counter, name: '', categoryId: undefined, goal: undefined, deleted: true, updatedAt })
    const own = db.events.where('counterId').equals(id)
    const eventIds = await own.primaryKeys()
    await own.modify((e) => {
      delete e.note
      e.deleted = true
      e.updatedAt = updatedAt
    })
    await track('counter', [id], updatedAt)
    await track('event', eventIds, updatedAt)
  })

// Events

const eventsOf = (counterId: string) => db.events.where('counterId').equals(counterId).toArray()

async function insertEvent(counterId: string, delta: number, date: Date, note?: string) {
  const now = await stamp()
  const id = crypto.randomUUID()
  await db.events.add({ id, counterId, delta, at: toLocalIso(date), note, createdAt: now, updatedAt: now })
  await track('event', [id], now)
  return id
}

/** One tap: +step, now. */
export const count = (counterId: string) =>
  write(async () => {
    const counter = await db.counters.get(counterId)
    if (counter) await insertEvent(counterId, counter.step, new Date())
  })

export const backdate = (counterId: string, date: Date, delta: number, note?: string) =>
  write(async () => {
    await insertEvent(counterId, delta, date, note?.trim() || undefined)
  })

/** −1 for today; does nothing if today is already at zero. */
export const decrement = (counterId: string) =>
  write(async () => {
    const now = new Date()
    const totals = dayTotals(await eventsOf(counterId))
    if (dayValue(totals, counterId, dayKeyOf(toLocalIso(now))) > 0) await insertEvent(counterId, -1, now)
  })

async function markDeleted(id: string) {
  const updatedAt = await stamp()
  await db.events.update(id, { deleted: true, updatedAt })
  await track('event', [id], updatedAt)
}

export const deleteEvent = (id: string) => write(() => markDeleted(id))

export const undo = (counterId: string) =>
  write(async () => {
    const last = lastRecorded(await eventsOf(counterId))
    if (last) await markDeleted(last.id)
  })

export const updateEvent = (id: string, changes: { at?: string; note?: string }) =>
  write(async () => {
    const event = await db.events.get(id)
    if (!event) return
    const next: CountEvent = { ...event, ...changes, updatedAt: await stamp() }
    next.note = next.note?.trim() || undefined
    await db.events.put(next)
    await track('event', [id], next.updatedAt)
  })

// Categories

export const createCategory = (name: string) =>
  write(async () => {
    const id = crypto.randomUUID()
    const order = nextOrder(await db.categories.toArray())
    const updatedAt = await stamp()
    await db.categories.add({ id, name: name.trim(), order, updatedAt })
    await track('category', [id], updatedAt)
    return id
  })

export const renameCategory = (id: string, name: string) =>
  write(async () => {
    const updatedAt = await stamp()
    await db.categories.update(id, { name: name.trim(), updatedAt })
    await track('category', [id], updatedAt)
  })

/** Counters of a deleted category move to "no category". */
export const deleteCategory = (category: Category) =>
  write(async () => {
    const updatedAt = await stamp()
    await db.categories.put({ ...category, name: '', deleted: true, updatedAt })
    const members = db.counters.filter((c) => c.categoryId === category.id)
    const counterIds = await members.primaryKeys()
    await members.modify((c) => {
      delete c.categoryId
      c.updatedAt = updatedAt
    })
    await track('category', [category.id], updatedAt)
    await track('counter', counterIds, updatedAt)
  })

// Settings

export const saveSettings = async (changes: Partial<Settings>) =>
  write(async () => {
    const current = (await db.meta.get('settings'))?.value as Partial<Settings> | undefined
    const updatedAt = await stamp()
    await db.meta.put({ key: 'settings', value: { ...current, ...changes, updatedAt } })
    await track('settings', ['settings'], updatedAt)
  })
