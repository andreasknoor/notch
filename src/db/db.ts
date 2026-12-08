import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Entity } from '../domain/protocol'
import type { Category, Counter, CountEvent } from '../domain/types'

export type Meta = { key: string; value: unknown }
/** A record changed locally and not yet sent; the content is read when sending. */
export type OutboxEntry = { ref: string; entity: Entity; id: string; updatedAt: string }

export const db = new Dexie('notch') as Dexie & {
  categories: EntityTable<Category, 'id'>
  counters: EntityTable<Counter, 'id'>
  events: EntityTable<CountEvent, 'id'>
  meta: Table<Meta, string>
  outbox: Table<OutboxEntry, string>
}

db.version(1).stores({
  categories: 'id',
  counters: 'id',
  events: 'id, counterId',
  meta: 'key',
})

db.version(2).stores({
  outbox: 'ref',
})
