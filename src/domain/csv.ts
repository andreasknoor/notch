import { byTimeDesc } from './aggregate'
import { dayKeyOf, timeOf } from './time'
import type { Category, Counter, CountEvent, Lang } from './types'

export type CsvData = { categories: Category[]; counters: Counter[]; events: CountEvent[] }
export type CsvHeaders = [date: string, time: string, counter: string, category: string, delta: string, note: string]

function textCell(value: string, separator: string): string {
  // Spreadsheets execute cells starting with these characters as formulas.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return safe.includes(separator) || /["\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

const separator = (lang: Lang) => (lang === 'de' ? ';' : ',')

/** One row per event, oldest first. German spreadsheets expect ";" as separator. */
export function eventsCsv(data: CsvData, headers: CsvHeaders, lang: Lang): string {
  const sep = separator(lang)
  const counters = new Map(data.counters.filter((c) => !c.deleted).map((c) => [c.id, c]))
  const categories = new Map(data.categories.filter((c) => !c.deleted).map((c) => [c.id, c.name]))

  const rows = data.events
    .filter((e) => !e.deleted && counters.has(e.counterId))
    .sort((a, b) => byTimeDesc(b, a))
    .map((e) => {
      const counter = counters.get(e.counterId)!
      return [
        dayKeyOf(e.at),
        timeOf(e.at),
        textCell(counter.name, sep),
        textCell(categories.get(counter.categoryId ?? '') ?? '', sep),
        String(e.delta),
        textCell(e.note ?? '', sep),
      ].join(sep)
    })

  const head = headers.map((h) => textCell(h, sep)).join(sep)
  return [head, ...rows].join('\r\n') + '\r\n'
}

/** Aggregated table of the selected range: text columns first, then one number column per period. */
export function tableCsv(headers: string[], rows: { labels: string[]; values: number[] }[], lang: Lang): string {
  const sep = separator(lang)
  const lines = [
    headers.map((h) => textCell(h, sep)).join(sep),
    ...rows.map((r) => [...r.labels.map((l) => textCell(l, sep)), ...r.values.map(String)].join(sep)),
  ]
  return lines.join('\r\n') + '\r\n'
}
