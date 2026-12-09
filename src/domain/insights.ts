/** All numbers of the insights and report screens. Pure functions over the day totals. */
import type { DayTotals } from './aggregate'
import { addDays, daysBetween, periodRange, shiftPeriod, startOf, type DayKey, type Granularity } from './time'
import type { Counter } from './types'

export type Mode = 'total' | 'week' | 'month' | 'free'
export type Range = { from: DayKey; to: DayKey }

const BUCKETS = { week: 12, month: 12 } as const

/** Per counter: the days with a positive total in order, and running sums over them. */
type DayIndex = { days: DayKey[]; sums: number[] }

// The day totals are rebuilt, never changed, whenever counts change, so they can key a cache.
const indexes = new WeakMap<DayTotals, Map<string, DayIndex>>()

function dayIndex(totals: DayTotals, id: string): DayIndex {
  let byCounter = indexes.get(totals)
  if (!byCounter) indexes.set(totals, (byCounter = new Map()))
  let index = byCounter.get(id)
  if (!index) {
    const entries = [...(totals.get(id) ?? [])].filter(([, value]) => value > 0).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    const sums = [0]
    for (const [, value] of entries) sums.push(sums.at(-1)! + value)
    index = { days: entries.map(([day]) => day), sums }
    byCounter.set(id, index)
  }
  return index
}

/** Position of the first day after `day` (or at it, with `inclusive`). */
function position(days: DayKey[], day: DayKey, inclusive: boolean): number {
  let low = 0
  let high = days.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (inclusive ? days[middle]! < day : days[middle]! <= day) low = middle + 1
    else high = middle
  }
  return low
}

/** Sum over a range; each day counts at least zero. Logarithmic in the number of days. */
export function rangeSum(totals: DayTotals, ids: readonly string[], { from, to }: Range): number {
  if (from > to) return 0
  let sum = 0
  for (const id of ids) {
    const { days, sums } = dayIndex(totals, id)
    sum += sums[position(days, to, false)]! - sums[position(days, from, true)]!
  }
  return sum
}

export function firstDay(totals: DayTotals, ids: readonly string[]): DayKey | undefined {
  let first: DayKey | undefined
  for (const id of ids) {
    const day = dayIndex(totals, id).days[0]
    if (day && (!first || day < first)) first = day
  }
  return first
}

/** The periods covering a range, clipped to it. */
export function buckets(granularity: Granularity, range: Range): Range[] {
  const result: Range[] = []
  for (let start = startOf(granularity, range.from); start <= range.to; start = shiftPeriod(granularity, start, 1)) {
    const { to } = periodRange(granularity, start)
    result.push({ from: start < range.from ? range.from : start, to: to > range.to ? range.to : to })
  }
  return result
}

export function freeGranularity({ from, to }: Range): Granularity {
  const days = daysBetween(from, to) + 1
  if (days <= 31) return 'day'
  if (days <= 182) return 'week'
  if (days <= 1096) return 'month'
  return 'quarter'
}

export type Comparison = {
  current: Range
  previous: Range
  currentSum: number
  previousSum: number
  /** relative change, null if there is nothing to compare with */
  change: number | null
  /** the current period is still running, so the previous one is cut at the same point */
  partial: boolean
}

function compare(totals: DayTotals, ids: readonly string[], current: Range, previous: Range, partial: boolean): Comparison {
  const currentSum = rangeSum(totals, ids, current)
  const previousSum = rangeSum(totals, ids, previous)
  const change = previousSum > 0 ? (currentSum - previousSum) / previousSum : null
  return { current, previous, currentSum, previousSum, change, partial }
}

/** The calendar period containing `day` against the one before, like for like while it runs. */
export function periodComparison(
  totals: DayTotals,
  ids: readonly string[],
  granularity: Granularity,
  day: DayKey,
  today: DayKey,
): Comparison {
  const current = periodRange(granularity, day)
  const previous = periodRange(granularity, shiftPeriod(granularity, day, -1))
  const partial = today >= current.from && today < current.to
  if (partial) {
    const sameDay = addDays(previous.from, daysBetween(current.from, today))
    current.to = today
    if (sameDay < previous.to) previous.to = sameDay
  }
  return compare(totals, ids, current, previous, partial)
}

export type Analysis = {
  range: Range
  granularity: Granularity
  buckets: Range[]
  rows: { id: string; values: number[]; sum: number }[]
  totals: number[]
  sum: number
  /** per period since the first count; the unfinished current one is left out */
  average: number
  averageSkipsCurrent: boolean
  /** index of the strongest period, -1 if nothing was counted */
  best: number
  comparison: Comparison | null
}

export function analyze(
  totals: DayTotals,
  ids: readonly string[],
  mode: Mode,
  today: DayKey,
  free?: Range,
): Analysis {
  let range: Range
  let granularity: Granularity
  if (mode === 'free' && free) {
    range = free.from <= free.to ? { ...free } : { from: free.to, to: free.from }
    granularity = freeGranularity(range)
  } else if (mode === 'total') {
    // from the first count until today
    range = { from: firstDay(totals, ids) ?? today, to: today }
    if (range.from > today) range.from = today
    granularity = freeGranularity(range)
  } else {
    granularity = mode === 'free' ? 'week' : mode
    const count = mode === 'free' ? BUCKETS.week : BUCKETS[mode]
    range = { from: shiftPeriod(granularity, today, 1 - count), to: periodRange(granularity, today).to }
  }

  const periods = buckets(granularity, range)
  const rows = ids.map((id) => {
    const values = periods.map((p) => rangeSum(totals, [id], p))
    return { id, values, sum: values.reduce((a, b) => a + b, 0) }
  })
  const sums = periods.map((_, i) => rows.reduce((a, row) => a + row.values[i]!, 0))
  const sum = sums.reduce((a, b) => a + b, 0)

  const first = firstDay(totals, ids)
  // indices of the periods since the first count, and of those that are over
  const active = periods.flatMap((p, i) => (first && p.to >= first && p.from <= today ? [i] : []))
  const finished = active.filter((i) => periods[i]!.to < today)
  // with nothing finished yet, the current period is all there is
  const averaged = finished.length ? finished : active

  // everything ever counted has nothing before it to compare with
  let comparison: Comparison | null = null
  if (mode === 'free') {
    const partial = today >= range.from && today < range.to
    const current = { from: range.from, to: partial ? today : range.to }
    const length = daysBetween(current.from, current.to)
    const previousTo = addDays(current.from, -1)
    comparison = compare(totals, ids, current, { from: addDays(previousTo, -length), to: previousTo }, partial)
  } else if (mode !== 'total') {
    comparison = periodComparison(totals, ids, granularity, today, today)
  }

  return {
    range,
    granularity,
    buckets: periods,
    rows,
    totals: sums,
    sum,
    average: averaged.length ? averaged.reduce((a, i) => a + sums[i]!, 0) / averaged.length : 0,
    averageSkipsCurrent: averaged.length < active.length,
    best: sum > 0 ? sums.indexOf(Math.max(...sums)) : -1,
    comparison,
  }
}

/**
 * How many goal periods inside the range were reached. Periods start with the first count;
 * a running period only counts once its target is met.
 */
export function goalAttainment(totals: DayTotals, counters: readonly Counter[], range: Range, today: DayKey) {
  let reached = 0
  let total = 0
  for (const counter of counters) {
    const first = firstDay(totals, [counter.id])
    if (!counter.goal || !first) continue
    const { period, target } = counter.goal
    for (let start = startOf(period, range.from); start <= range.to; start = shiftPeriod(period, start, 1)) {
      const span = periodRange(period, start)
      if (span.from < range.from || span.to > range.to || span.to < first || span.from > today) continue
      const met = rangeSum(totals, [counter.id], span) >= target
      if (span.to >= today && !met) continue
      total++
      if (met) reached++
    }
  }
  return { reached, total }
}

/** 53 calendar weeks (Monday first) ending with the week of `to`; level 0–3 relative to the busiest day. */
export function heatmap(totals: DayTotals, ids: readonly string[], to: DayKey) {
  const start = addDays(startOf('week', to), -52 * 7)
  const days = Array.from({ length: 53 * 7 }, (_, i) => {
    const day = addDays(start, i)
    return { day, value: day > to ? null : rangeSum(totals, ids, { from: day, to: day }) }
  })
  const max = Math.max(1, ...days.map((d) => d.value ?? 0))
  return days.map((d) => ({ ...d, level: d.value ? Math.ceil((d.value / max) * 3) : 0 }))
}
