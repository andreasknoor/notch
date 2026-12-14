import { describe, expect, it } from 'vitest'
import { dayTotals, dayValue, goalProgress, lastRecorded, periodTotal, reachesGoal } from '../src/domain/aggregate'
import type { Counter, CountEvent } from '../src/domain/types'

let n = 0
const event = (at: string, delta = 1, extra: Partial<CountEvent> = {}): CountEvent => ({
  id: String(++n),
  counterId: 'a',
  at: `${at}T12:00:00+01:00`,
  delta,
  createdAt: String(n).padStart(6, '0'),
  updatedAt: String(n).padStart(6, '0'),
  ...extra,
})

describe('aggregation', () => {
  const totals = dayTotals([
    event('2026-11-30', 4),
    event('2026-12-01', 2),
    event('2026-12-07'),
    event('2026-12-08', 3),
    event('2026-12-08', -1),
    event('2026-12-08', 5, { deleted: true }),
    event('2026-12-08', 7, { counterId: 'b' }),
  ])

  it('sums day, week and month per counter, ignoring deleted events', () => {
    expect(periodTotal(totals, 'a', 'day', '2026-12-08')).toBe(2)
    expect(periodTotal(totals, 'a', 'week', '2026-12-08')).toBe(3)
    expect(periodTotal(totals, 'a', 'month', '2026-12-08')).toBe(5)
    expect(periodTotal(totals, 'a', 'week', '2026-12-01')).toBe(6)
    expect(periodTotal(totals, 'unknown', 'day', '2026-12-08')).toBe(0)
  })

  it('never lets a day go negative, also within a week', () => {
    const t = dayTotals([event('2026-12-07', -1), event('2026-12-08', 2)])
    expect(dayValue(t, 'a', '2026-12-07')).toBe(0)
    expect(periodTotal(t, 'a', 'week', '2026-12-08')).toBe(2)
  })

  it('measures a goal in its own period and caps the percentage', () => {
    const counter = { id: 'a', goal: { period: 'week', target: 2 } } as Counter
    expect(goalProgress(totals, counter, '2026-12-08')).toEqual({ period: 'week', target: 2, value: 3, percent: 100 })
    expect(goalProgress(totals, { id: 'a' } as Counter, '2026-12-08')).toBeUndefined()
  })

  it('knows which tap reaches a goal', () => {
    expect(reachesGoal({ value: 4, target: 5 }, 1)).toBe(true)
    expect(reachesGoal({ value: 3, target: 5 }, 1)).toBe(false)
    expect(reachesGoal({ value: 1, target: 5 }, 10)).toBe(true)
    expect(reachesGoal({ value: 5, target: 5 }, 1)).toBe(false)
    expect(reachesGoal(undefined, 1)).toBe(false)
  })

  it('treats the most recently recorded count as the last one, even if backdated', () => {
    const today = event('2026-12-08')
    const backdated = event('2026-12-01')
    const removed = event('2026-12-08', 1, { deleted: true })
    expect(lastRecorded([today, backdated, removed])).toBe(backdated)
  })
})

describe('total view', () => {
  it('adds up every day, however long ago', () => {
    const events = [
      { counterId: 'a', delta: 2, at: '2020-01-01T10:00:00+01:00' },
      { counterId: 'a', delta: 1, at: '2026-12-08T10:00:00+01:00' },
    ] as CountEvent[]
    expect(periodTotal(dayTotals(events), 'a', 'total', '2026-12-08')).toBe(3)
    expect(periodTotal(dayTotals(events), 'a', 'day', '2026-12-08')).toBe(1)
  })
})
