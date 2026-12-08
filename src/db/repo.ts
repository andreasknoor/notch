/** All writes go through here: each one is atomic and stamps `updatedAt` with the HLC. */
import { lastRecorded, dayTotals, dayValue } from '../domain/aggregate'
import type { Backup } from '../domain/backup'
import { nextHlc } from '../domain/hlc'
import { isNewer } from '../domain/merge'
import { dayKeyOf, toLocalIso } from '../domain/time'
import type { Category, Counter, CountEvent, Settings } from '../domain/types'
import { db } from './db'
import { notifyLocalChange, track, trackRecords } from './outbox'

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

export type CounterInput = Pick<Counter, 'name' | 'description' | 'color' | 'categoryId' | 'step' | 'goal'>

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
    await db.counters.put({ ...counter, name: '', description: undefined, categoryId: undefined, goal: undefined, deleted: true, updatedAt })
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

/**
 * Puts the counters into the given order. They keep their set of order values, so
 * counters outside the list stay where they are, and only moved ones are written.
 */
export const reorderCounters = (ids: string[]) =>
  write(async () => {
    const counters = (await db.counters.bulkGet(ids)).filter((c) => c !== undefined)
    const slots = counters.map((c) => c.order).sort((a, b) => a - b)
    // two devices may have given out the same number
    for (let i = 1; i < slots.length; i++) slots[i] = Math.max(slots[i]!, slots[i - 1]! + 1)
    const moved = counters.map((counter, i) => ({ counter, order: slots[i]! })).filter((m) => m.counter.order !== m.order)
    if (!moved.length) return
    const updatedAt = await stamp()
    await db.counters.bulkPut(moved.map(({ counter, order }) => ({ ...counter, order, updatedAt })))
    await track('counter', moved.map((m) => m.counter.id), updatedAt)
  })

// Events

const eventsOf = (counterId: string) => db.events.where('counterId').equals(counterId).toArray()

async function insertEvent(counterId: string, delta: number, date: Date, note?: string, id: string = crypto.randomUUID()) {
  const now = await stamp()
  await db.events.add({ id, counterId, delta, at: toLocalIso(date), note, createdAt: now, updatedAt: now })
  await track('event', [id], now)
  return id
}

/** One tap: +step, now. */
export const count = (counterId: string, id?: string) =>
  write(async () => {
    const counter = await db.counters.get(counterId)
    if (counter) await insertEvent(counterId, counter.step, new Date(), undefined, id)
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

// Backup

type Mergeable = { id: string; updatedAt: string }

/**
 * Merges a backup by ID with the same rule as sync: the newer version of a record wins,
 * so nothing changed or deleted since the backup is rolled back. Returns the number of
 * records taken over.
 */
export const importBackup = (backup: Backup) =>
  write(async () => {
    let newest = ((await db.meta.get('hlc'))?.value as string | undefined) ?? ''
    let imported = 0

    async function merge(entity: 'category' | 'counter' | 'event', records: Mergeable[]) {
      const table = (
        entity === 'category' ? db.categories : entity === 'counter' ? db.counters : db.events
      ) as unknown as {
        bulkGet(ids: string[]): Promise<(Mergeable | undefined)[]>
        bulkPut(records: Mergeable[]): Promise<unknown>
      }
      const local = await table.bulkGet(records.map((r) => r.id))
      const wins = records.filter((r, i) => isNewer(r.updatedAt, local[i]?.updatedAt))
      for (const r of records) if (r.updatedAt > newest) newest = r.updatedAt
      if (!wins.length) return
      await table.bulkPut(wins)
      await trackRecords(entity, wins)
      imported += wins.length
    }

    await merge('category', backup.categories)
    await merge('counter', backup.counters)
    await merge('event', backup.events)
    if (newest) await db.meta.put({ key: 'hlc', value: newest })

    // language and theme only on a device that has not chosen its own yet
    if (!(await db.meta.get('settings'))) {
      const updatedAt = await stamp()
      await db.meta.put({ key: 'settings', value: { ...backup.settings, updatedAt } })
      await track('settings', ['settings'], updatedAt)
    }
    return imported
  })
