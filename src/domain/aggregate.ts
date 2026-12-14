import { dayKeyOf, periodRange, type DayKey, type Period } from './time'
import type { Counter, CountEvent } from './types'

/** counterId → day → raw sum of deltas */
export type DayTotals = Map<string, Map<DayKey, number>>

export function dayTotals(events: readonly CountEvent[]): DayTotals {
  const totals: DayTotals = new Map()
  for (const e of events) {
    if (e.deleted) continue
    let days = totals.get(e.counterId)
    if (!days) totals.set(e.counterId, (days = new Map()))
    const day = dayKeyOf(e.at)
    days.set(day, (days.get(day) ?? 0) + e.delta)
  }
  return totals
}

/** A day never counts below zero, e.g. after deleting the +1 that a −1 corrected. */
export const dayValue = (totals: DayTotals, counterId: string, day: DayKey): number =>
  Math.max(0, totals.get(counterId)?.get(day) ?? 0)

/** What the big numbers can show: everything ever counted, or the current day, week or month. */
export type View = Period | 'total'
export const VIEWS: readonly View[] = ['total', 'day', 'week', 'month']

export const inView = (day: DayKey, view: View, today: DayKey): boolean => {
  if (view === 'total') return true
  const { from, to } = periodRange(view, today)
  return day >= from && day <= to
}

export function periodTotal(totals: DayTotals, counterId: string, view: View, today: DayKey): number {
  let sum = 0
  for (const [day, value] of totals.get(counterId) ?? []) {
    if (inView(day, view, today)) sum += Math.max(0, value)
  }
  return sum
}

export function goalProgress(totals: DayTotals, counter: Counter, today: DayKey) {
  if (!counter.goal) return undefined
  const { period, target } = counter.goal
  const value = periodTotal(totals, counter.id, period, today)
  return { period, target, value, percent: Math.min(100, Math.round((value / target) * 100)) }
}

/** Whether counting `step` more is what reaches the goal. */
export const reachesGoal = (goal: { value: number; target: number } | undefined, step: number): boolean =>
  !!goal && goal.value < goal.target && goal.value + step >= goal.target

/** Newest first by the time the count happened. */
export const byTimeDesc = (a: CountEvent, b: CountEvent): number =>
  Date.parse(b.at) - Date.parse(a.at) || b.createdAt.localeCompare(a.createdAt)

/** The most recently recorded count (not necessarily the latest in time: backdating). */
export function lastRecorded(events: readonly CountEvent[]): CountEvent | undefined {
  let last: CountEvent | undefined
  for (const e of events) {
    if (!e.deleted && (!last || e.createdAt > last.createdAt)) last = e
  }
  return last
}
