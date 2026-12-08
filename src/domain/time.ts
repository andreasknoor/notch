/** Calendar day "YYYY-MM-DD". Day arithmetic runs in UTC so DST never shifts a date. */
export type DayKey = string
export type Period = 'day' | 'week' | 'month'
export type Granularity = Period | 'quarter' | 'year'

const pad = (n: number, len = 2) => String(n).padStart(len, '0')

export function localDayKey(date: Date): DayKey {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** ISO 8601 in the device's local time including the offset valid on that date. */
export function toLocalIso(date: Date): string {
  const offset = -date.getTimezoneOffset()
  const abs = Math.abs(offset)
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  return `${localDayKey(date)}T${time}${offset < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

/** The day a count belongs to: the one on the wall clock where it was recorded. */
export const dayKeyOf = (at: string): DayKey => at.slice(0, 10)
export const timeOf = (at: string): string => at.slice(11, 16)

export const utcDate = (day: DayKey): Date => new Date(`${day}T00:00:00Z`)
const fromUtc = (date: Date): DayKey => date.toISOString().slice(0, 10)
const utcDay = (year: number, month: number, day: number): DayKey => fromUtc(new Date(Date.UTC(year, month, day)))

export function addDays(day: DayKey, days: number): DayKey {
  const d = utcDate(day)
  d.setUTCDate(d.getUTCDate() + days)
  return fromUtc(d)
}

/** Monday = 1 … Sunday = 7 */
export const isoWeekday = (day: DayKey): number => utcDate(day).getUTCDay() || 7

export function isoWeek(day: DayKey): { year: number; week: number } {
  // ISO 8601: a week belongs to the year of its Thursday.
  const thursday = addDays(day, 4 - isoWeekday(day))
  const year = Number(thursday.slice(0, 4))
  const days = (utcDate(thursday).getTime() - Date.UTC(year, 0, 1)) / 86_400_000
  return { year, week: Math.floor(days / 7) + 1 }
}

export function startOf(granularity: Granularity, day: DayKey): DayKey {
  if (granularity === 'day') return day
  if (granularity === 'week') return addDays(day, 1 - isoWeekday(day))
  const d = utcDate(day)
  const month = granularity === 'month' ? d.getUTCMonth() : granularity === 'quarter' ? d.getUTCMonth() - (d.getUTCMonth() % 3) : 0
  return utcDay(d.getUTCFullYear(), month, 1)
}

const MONTHS = { month: 1, quarter: 3, year: 12 } as const

/** First day of the period `steps` periods away from the one containing `day`. */
export function shiftPeriod(granularity: Granularity, day: DayKey, steps: number): DayKey {
  const start = startOf(granularity, day)
  if (granularity === 'day') return addDays(start, steps)
  if (granularity === 'week') return addDays(start, steps * 7)
  const d = utcDate(start)
  return utcDay(d.getUTCFullYear(), d.getUTCMonth() + steps * MONTHS[granularity], 1)
}

export function periodRange(granularity: Granularity, day: DayKey): { from: DayKey; to: DayKey } {
  const from = startOf(granularity, day)
  return { from, to: addDays(shiftPeriod(granularity, from, 1), -1) }
}

export const daysBetween = (from: DayKey, to: DayKey): number =>
  Math.round((utcDate(to).getTime() - utcDate(from).getTime()) / 86_400_000)
