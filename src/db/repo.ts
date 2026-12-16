/** All writes go through here: each one is atomic and stamps `updatedAt` with the HLC. */
import { lastRecorded, dayTotals, dayValue } from '../domain/aggregate'
import type { Backup } from '../domain/backup'
import { nextHlc } from '../domain/hlc'
import { isNewer, patch, type Stamped } from '../domain/merge'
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

type Patchable = Stamped & { id: string }

/**
 * Applies field changes to records and stores and queues only those that really changed:
 * an unchanged record keeps its stamp, so it is neither rewritten nor sent again.
 */
async function savePatched<T extends Patchable>(
  entity: 'category' | 'counter' | 'event',
  table: { bulkPut(items: readonly NoInfer<T>[]): unknown },
  records: T[],
  changes: (record: T) => Partial<Omit<T, 'updatedAt' | 'fieldStamps'>>,
  updatedAt: string,
) {
  const changed = records.map((r) => patch(r, changes(r), updatedAt)).filter((next, i) => next !== records[i])
  if (!changed.length) return
  await table.bulkPut(changed)
  await trackRecords(entity, changed)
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
    const counter = await db.counters.get(id)
    if (counter) await savePatched('counter', db.counters, [counter], () => changes, updatedAt)
  })

/** Permanent deletion from the archive: only content-free deletion markers remain. */
export const purgeCounter = (id: string) =>
  write(async () => {
    const counter = await db.counters.get(id)
    if (!counter?.archived) return
    const updatedAt = await stamp()
    const content = { name: '', description: undefined, categoryId: undefined, goal: undefined, deleted: true }
    await savePatched('counter', db.counters, [counter], () => content, updatedAt)
    // only the counts known here: counts another device adds later are not deleted with them
    const events = await db.events.where('counterId').equals(id).toArray()
    await savePatched('event', db.events, events, () => ({ note: undefined, deleted: true }), updatedAt)
  })

/**
 * Starts a counter again at zero: the old one keeps all its counts in the archive under
 * `archivedName`, a new one with the same settings takes its place. Returns the new id.
 */
export const resetCounter = (id: string, archivedName: string) =>
  write(async () => {
    const old = await db.counters.get(id)
    if (!old || old.deleted) return undefined
    const updatedAt = await stamp()
    const next = crypto.randomUUID()
    const { name, description, color, categoryId, step, goal, order } = old
    await db.counters.add({ id: next, name, description, color, categoryId, step, goal, order, archived: false, updatedAt })
    await track('counter', [next], updatedAt)
    await savePatched('counter', db.counters, [old], () => ({ archived: true, name: archivedName }), updatedAt)
    return next
  })

/**
 * Puts the records into the given order. They keep their set of order values, so
 * records outside the list stay where they are, and only moved ones are written.
 */
const reorder = <T extends Patchable & { order: number }>(
  entity: 'category' | 'counter',
  table: { bulkGet(ids: string[]): PromiseLike<(T | undefined)[]>; bulkPut(items: readonly T[]): unknown },
  ids: string[],
) =>
  write(async () => {
    const records = (await table.bulkGet(ids)).filter((r) => r !== undefined)
    const slots = records.map((r) => r.order).sort((a, b) => a - b)
    // two devices may have given out the same number
    for (let i = 1; i < slots.length; i++) slots[i] = Math.max(slots[i]!, slots[i - 1]! + 1)
    const moved = records.map((record, i) => ({ record, order: slots[i]! })).filter((m) => m.record.order !== m.order)
    if (!moved.length) return
    const updatedAt = await stamp()
    const orders = new Map(moved.map((m) => [m.record.id, m.order]))
    await savePatched<T>(entity, table, moved.map((m) => m.record), (r) => ({ order: orders.get(r.id)! }) as Partial<T>, updatedAt)
  })

export const reorderCounters = (ids: string[]) => reorder<Counter>('counter', db.counters, ids)

// Events

const eventsOf = (counterId: string) => db.events.where('counterId').equals(counterId).toArray()

async function insertEvent(counterId: string, delta: number, date: Date, note?: string, id: string = crypto.randomUUID()) {
  const now = await stamp()
  await db.events.add({ id, counterId, delta, at: toLocalIso(date), note, createdAt: now, updatedAt: now })
  await track('event', [id], now)
  return id
}

/** One tap: +step, now. */
export const count = (counterId: string, id?: string, note?: string) =>
  write(async () => {
    const counter = await db.counters.get(counterId)
    if (counter) await insertEvent(counterId, counter.step, new Date(), note?.trim() || undefined, id)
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
  const event = await db.events.get(id)
  if (event) await savePatched('event', db.events, [event], () => ({ deleted: true }), updatedAt)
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
    const fields: Partial<CountEvent> = { ...changes }
    if ('note' in changes) fields.note = changes.note?.trim() || undefined
    await savePatched('event', db.events, [event], () => fields, await stamp())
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
    const category = await db.categories.get(id)
    if (category) await savePatched('category', db.categories, [category], () => ({ name: name.trim() }), updatedAt)
  })

export const reorderCategories = (ids: string[]) => reorder<Category>('category', db.categories, ids)

/** Counters of a deleted category move to "no category". */
export const deleteCategory = (category: Category) =>
  write(async () => {
    const updatedAt = await stamp()
    const stored = (await db.categories.get(category.id)) ?? category
    await savePatched('category', db.categories, [stored], () => ({ name: '', deleted: true }), updatedAt)
    const members = await db.counters.filter((c) => c.categoryId === category.id).toArray()
    await savePatched('counter', db.counters, members, () => ({ categoryId: undefined }), updatedAt)
  })

// Settings

export const saveSettings = async (changes: Partial<Settings>) =>
  write(async () => {
    const current = (await db.meta.get('settings'))?.value as (Partial<Settings> & Partial<Stamped>) | undefined
    const updatedAt = await stamp()
    const next = current?.updatedAt ? patch(current as Partial<Settings> & Stamped, changes, updatedAt) : { ...current, ...changes, updatedAt }
    if (next === current) return
    await db.meta.put({ key: 'settings', value: next })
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
