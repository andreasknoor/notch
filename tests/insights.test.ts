import { describe, expect, it } from 'vitest'
import { dayTotals } from '../src/domain/aggregate'
import { tableCsv } from '../src/domain/csv'
import { analyze, buckets, freeGranularity, goalAttainment, heatmap, periodComparison, rangeSum } from '../src/domain/insights'
import { periodRange, shiftPeriod } from '../src/domain/time'
import type { Counter, CountEvent } from '../src/domain/types'

const totalsOf = (entries: [day: string, delta: number, counter?: string][]) =>
  dayTotals(
    entries.map(([day, delta, counterId = 'a'], i) => ({ id: String(i), counterId, delta, at: `${day}T10:00:00+01:00` }) as CountEvent),
  )

describe('calendar periods', () => {
  it('knows quarters and years', () => {
    expect(periodRange('quarter', '2026-12-08')).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    expect(periodRange('year', '2026-12-08')).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    expect(shiftPeriod('quarter', '2026-02-10', -1)).toBe('2025-10-01')
    expect(shiftPeriod('month', '2026-03-31', -1)).toBe('2026-02-01')
  })

  it('clips buckets to a free range and picks a readable granularity', () => {
    expect(buckets('month', { from: '2026-10-15', to: '2026-12-08' })).toEqual([
      { from: '2026-10-15', to: '2026-10-31' },
      { from: '2026-11-01', to: '2026-11-30' },
      { from: '2026-12-01', to: '2026-12-08' },
    ])
    expect(freeGranularity({ from: '2026-12-01', to: '2026-12-31' })).toBe('day')
    expect(freeGranularity({ from: '2026-10-01', to: '2026-12-31' })).toBe('week')
    expect(freeGranularity({ from: '2025-01-01', to: '2026-12-31' })).toBe('month')
    expect(freeGranularity({ from: '2020-01-01', to: '2026-12-31' })).toBe('quarter')
  })
})

describe('periodComparison', () => {
  // 2026-12-08 is a Tuesday
  const totals = totalsOf([
    ['2026-11-30', 2],
    ['2026-12-01', 1],
    ['2026-12-04', 10],
    ['2026-12-07', 4],
    ['2026-12-08', 2],
  ])

  it('compares a running week only up to the same weekday', () => {
    const result = periodComparison(totals, ['a'], 'week', '2026-12-08', '2026-12-08')
    expect(result).toMatchObject({ partial: true, currentSum: 6, previousSum: 3, change: 1 })
    expect(result.previous).toEqual({ from: '2026-11-30', to: '2026-12-01' })
  })

  it('compares finished periods in full, also on the last day', () => {
    expect(periodComparison(totals, ['a'], 'week', '2026-12-01', '2026-12-08')).toMatchObject({ partial: false, currentSum: 13 })
    // April has 30 days: on its last day it is complete and March counts in full
    expect(periodComparison(totals, ['a'], 'month', '2026-04-30', '2026-04-30').previous.to).toBe('2026-03-31')
  })

  it('has no change without a previous value', () => {
    expect(periodComparison(totals, ['a'], 'year', '2026-12-08', '2026-12-08').change).toBeNull()
  })
})

describe('analyze', () => {
  const totals = totalsOf([
    ['2026-10-05', 3],
    ['2026-11-10', 5],
    ['2026-12-02', 1],
    ['2026-12-02', 7, 'b'],
  ])

  it('builds rows, totals and key figures; the average starts with the first count', () => {
    const result = analyze(totals, ['a', 'b'], 'month', '2026-12-08')
    expect(result.buckets).toHaveLength(12)
    expect(result.rows.map((r) => r.sum)).toEqual([9, 7])
    expect(result.totals.slice(-3)).toEqual([3, 5, 8])
    expect(result.sum).toBe(16)
    // October and November; December is not over yet
    expect(result.average).toBe(4)
    expect(result.best).toBe(11)
  })

  it('compares a free range with the equally long range before it', () => {
    const result = analyze(totals, ['a'], 'free', '2026-12-08', { from: '2026-11-30', to: '2026-11-01' })
    expect(result.range).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(result.comparison!.previous).toEqual({ from: '2026-10-02', to: '2026-10-31' })
    expect(result.comparison).toMatchObject({ currentSum: 5, previousSum: 3 })
  })

  it('stays empty without data', () => {
    expect(analyze(new Map(), ['a'], 'week', '2026-12-08')).toMatchObject({ sum: 0, average: 0, best: -1 })
  })
})

describe('goals and heatmap', () => {
  const counter = { id: 'a', goal: { period: 'week', target: 2 } } as Counter
  const totals = totalsOf([
    ['2026-11-17', 2],
    ['2026-11-24', 1],
    ['2026-12-01', 3],
    ['2026-12-07', 1],
  ])

  it('counts finished weeks since the first count; a running week only when reached', () => {
    const range = { from: '2026-10-05', to: '2026-12-13' }
    expect(goalAttainment(totals, [counter], range, '2026-12-08')).toEqual({ reached: 2, total: 3 })
    const met = totalsOf([['2026-12-07', 2]])
    expect(goalAttainment(met, [counter], range, '2026-12-08')).toEqual({ reached: 1, total: 1 })
  })

  it('covers 53 weeks starting on a Monday and leaves the future blank', () => {
    const cells = heatmap(totals, ['a'], '2026-12-08')
    expect(cells).toHaveLength(371)
    expect(cells[0]!.day).toBe('2025-12-08')
    expect(cells.find((c) => c.day === '2026-12-01')).toMatchObject({ value: 3, level: 3 })
    expect(cells.at(-1)).toMatchObject({ day: '2026-12-13', value: null, level: 0 })
  })
})

describe('tableCsv', () => {
  it('quotes labels and keeps numbers raw', () => {
    expect(tableCsv(['Counter', 'Nov'], [{ labels: ['=a,b'], values: [3] }], 'en')).toBe('Counter,Nov\r\n"\'=a,b",3\r\n')
  })
})

describe('average', () => {
  it('leaves out the unfinished current period', () => {
    // two full weeks with 10 and 6, then a week that has only just started
    const totals = totalsOf([['2026-11-23', 10], ['2026-12-01', 6], ['2026-12-07', 1]])
    const result = analyze(totals, ['a'], 'week', '2026-12-08')
    expect(result).toMatchObject({ sum: 17, average: 8, averageSkipsCurrent: true })
  })

  it('uses the current period while it is the only one', () => {
    const result = analyze(totalsOf([['2026-12-07', 3]]), ['a'], 'week', '2026-12-08')
    expect(result).toMatchObject({ average: 3, averageSkipsCurrent: false })
  })
})

describe('total', () => {
  const totals = totalsOf([['2025-03-10', 4], ['2026-12-08', 1]])

  it('runs from the first count until today and has nothing to compare with', () => {
    const result = analyze(totals, ['a'], 'total', '2026-12-08')
    expect(result.range).toEqual({ from: '2025-03-10', to: '2026-12-08' })
    expect(result).toMatchObject({ granularity: 'month', sum: 5, comparison: null })
  })

  it('is just today while nothing was counted', () => {
    const result = analyze(new Map(), ['a'], 'total', '2026-12-08')
    expect(result.range).toEqual({ from: '2026-12-08', to: '2026-12-08' })
  })
})

describe('rangeSum', () => {
  it('matches adding up day by day, for any range', () => {
    let state = 7
    const random = (n: number) => ((state = (state * 1664525 + 1013904223) >>> 0) % n)
    const day = (n: number) => new Date(Date.UTC(2024, 0, 1 + n)).toISOString().slice(0, 10)
    const totals = new Map([
      ['a', new Map(Array.from({ length: 300 }, () => [day(random(900)), random(7) - 2] as [string, number]))],
      ['b', new Map(Array.from({ length: 50 }, () => [day(random(900)), random(5)] as [string, number]))],
    ])
    const slow = (ids: string[], from: string, to: string) =>
      ids.reduce((sum, id) => sum + [...totals.get(id)!].filter(([d, v]) => d >= from && d <= to && v > 0).reduce((a, [, v]) => a + v, 0), 0)
    for (let i = 0; i < 200; i++) {
      const [x, y] = [day(random(950) - 20), day(random(950) - 20)]
      const range = x <= y ? { from: x, to: y } : { from: y, to: x }
      expect(rangeSum(totals, ['a', 'b'], range)).toBe(slow(['a', 'b'], range.from, range.to))
    }
    expect(rangeSum(totals, ['a'], { from: day(5), to: day(4) })).toBe(0)
  })
})
