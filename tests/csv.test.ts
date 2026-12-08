import { describe, expect, it } from 'vitest'
import { eventsCsv, type CsvHeaders } from '../src/domain/csv'
import type { Category, Counter, CountEvent } from '../src/domain/types'

const headers: CsvHeaders = ['Date', 'Time', 'Counter', 'Category', 'Delta', 'Note']
const categories = [{ id: 'k', name: 'Work' }] as Category[]
const counters = [{ id: 'a', name: 'Calls; big', categoryId: 'k' }] as Counter[]
const event = (at: string, delta: number, note?: string, deleted?: boolean) =>
  ({ id: at, counterId: 'a', at, delta, note, deleted, createdAt: at }) as CountEvent

describe('eventsCsv', () => {
  const events = [
    event('2026-12-08T10:30:00+01:00', -1, '=HYPERLINK("x")'),
    event('2026-12-07T09:00:00+01:00', 2, 'line\nbreak'),
    event('2026-12-07T09:00:00+01:00', 1, 'gone', true),
  ]

  it('writes one row per live event, oldest first, quoted and formula-safe', () => {
    expect(eventsCsv({ categories, counters, events }, headers, 'de')).toBe(
      'Date;Time;Counter;Category;Delta;Note\r\n' +
        '2026-12-07;09:00;"Calls; big";Work;2;"line\nbreak"\r\n' +
        '2026-12-08;10:30;"Calls; big";Work;-1;"\'=HYPERLINK(""x"")"\r\n',
    )
  })

  it('uses a comma for English', () => {
    expect(eventsCsv({ categories, counters, events: [] }, headers, 'en')).toBe('Date,Time,Counter,Category,Delta,Note\r\n')
  })
})
