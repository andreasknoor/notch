import { createContext, useContext } from 'react'
import { isoWeek, utcDate, type DayKey, type Granularity } from '../domain/time'
import type { Lang } from '../domain/types'
import de from './de.json'
import en from './en.json'

export type Key = keyof typeof de
export const dictionaries: Record<Lang, Record<Key, string>> = { de, en }

export const browserLang = (): Lang => (navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en')

export function translator(lang: Lang) {
  const number = new Intl.NumberFormat(lang)
  // Stored times are wall-clock values; formatting them as UTC keeps them unchanged.
  const when = new Intl.DateTimeFormat(lang, {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  })
  const whenWithYear = new Intl.DateTimeFormat(lang, {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  })
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 })
  const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' })
  const dates = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, { ...options, timeZone: 'UTC' })
  const dayShort = dates({ day: 'numeric', month: 'numeric' })
  const dayLong = dates({ day: 'numeric', month: 'short', year: 'numeric' })
  const monthShort = dates({ month: 'short' })
  const monthShortYear = dates({ month: 'short', year: '2-digit' })
  const monthLong = dates({ month: 'long', year: 'numeric' })

  const t = (key: Key, params: Record<string, string | number> = {}): string =>
    dictionaries[lang][key].replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = params[name]
      return value === undefined ? match : typeof value === 'number' ? number.format(value) : value
    })

  const quarterOf = (day: DayKey) => String(Math.floor(utcDate(day).getUTCMonth() / 3) + 1)

  return {
    lang,
    t,
    decimal: (value: number) => decimal.format(value),
    percent: (value: number | null) => (value === null ? '–' : percent.format(value)),
    day: (day: DayKey) => dayLong.format(utcDate(day)),
    weekday: (day: DayKey) => dates({ weekday: 'long' }).format(utcDate(day)),
    monthName: (day: DayKey) => dates({ month: 'long' }).format(utcDate(day)),
    dayRange: (from: DayKey, to: DayKey) =>
      from === to ? dayLong.format(utcDate(from)) : dayLong.formatRange(utcDate(from), utcDate(to)),
    /** Compact name of a period, for axes and table heads. */
    periodLabel(granularity: Granularity, day: DayKey, today: DayKey): string {
      const year = day.slice(0, 4)
      if (granularity === 'day') return dayShort.format(utcDate(day))
      if (granularity === 'week') return t('label.week', { n: String(isoWeek(day).week) })
      if (granularity === 'month') {
        return (year === today.slice(0, 4) ? monthShort : monthShortYear).format(utcDate(day))
      }
      if (granularity === 'quarter') return t('label.quarter', { q: quarterOf(day), y: year.slice(2) })
      return year
    },
    periodName: (granularity: 'month' | 'quarter', day: DayKey) =>
      granularity === 'month' ? monthLong.format(utcDate(day)) : t('label.quarterLong', { q: quarterOf(day), y: day.slice(0, 4) }),
    num: (value: number) => number.format(value),
    /** A point in time in the device's time zone. */
    instant: (millis: number) => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(millis),
    signed: (value: number) => (value > 0 ? `+${number.format(value)}` : `−${number.format(-value)}`),
    when(at: string): string {
      const date = new Date(`${at.slice(0, 19)}Z`)
      const sameYear = date.getUTCFullYear() === new Date().getFullYear()
      return (sameYear ? when : whenWithYear).format(date)
    },
  }
}

export type Translator = ReturnType<typeof translator>
export const I18nContext = createContext<Translator | null>(null)

export function useI18n(): Translator {
  const value = useContext(I18nContext)
  if (!value) throw new Error('I18nContext missing')
  return value
}
