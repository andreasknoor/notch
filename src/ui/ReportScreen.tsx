import { useEffect, useState } from 'react'
import type { DayTotals } from '../domain/aggregate'
import { firstDay, periodComparison } from '../domain/insights'
import { shiftPeriod, startOf } from '../domain/time'
import type { Category, Counter } from '../domain/types'
import { useI18n } from '../i18n'
import { Icon, Segmented } from './components'
import { saveFile } from './download'
import { goBack } from './hooks'
import { groupByCategory } from './insightsData'
import { reportPdf } from './reportPdf'

/** Only iOS sets this: in a home screen app, where window.print() does nothing. */
const cannotPrint = () => (navigator as { standalone?: boolean }).standalone === true

type Props = { categories: Category[]; counters: Counter[]; totals: DayTotals; today: string }

export function ReportScreen({ categories, counters, totals, today }: Props) {
  const { t, num, percent, periodName, periodLabel, dayRange } = useI18n()
  const [type, setType] = useState<'month' | 'quarter'>('month')
  const [chosen, setChosen] = useState('')

  const first = firstDay(totals, counters.map((c) => c.id))
  const current = startOf(type, today)
  const options = [current]
  while (first && options.at(-1)! > startOf(type, first)) options.push(shiftPeriod(type, options.at(-1)!, -1))
  // Default: the last finished period, which is what a conversation usually is about.
  const start = options.includes(chosen) ? chosen : (options[1] ?? current)

  const groups = groupByCategory(categories, counters, t('list.noCategory'))
    .map((g) => ({
      ...g,
      rows: g.counters
        .map((c) => ({ counter: c, ...periodComparison(totals, [c.id], type, start, today) }))
        .filter((r) => !r.counter.archived || r.currentSum > 0 || r.previousSum > 0),
    }))
    .filter((g) => g.rows.length > 0)

  const ids = groups.flatMap((g) => g.rows.map((r) => r.counter.id))
  const total = periodComparison(totals, ids, type, start, today)
  const previousName = periodName(type, shiftPeriod(type, start, -1))
  const title = t('report.title', { period: periodName(type, start) })
  const subtitle = total.partial
    ? t('report.partial', {
        current: dayRange(total.current.from, total.current.to),
        previous: dayRange(total.previous.from, total.previous.to),
      })
    : t('report.compare', { period: previousName })
  const columns = [periodLabel(type, start, today), periodLabel(type, shiftPeriod(type, start, -1), today)]

  const sharePdf = () => {
    const values = (r: typeof total) => [num(r.currentSum), num(r.previousSum), percent(r.change)]
    const pdf = reportPdf({
      title,
      subtitle,
      head: [t('csv.counter'), ...columns, 'Δ'],
      groups: groups.map((g) => ({ name: g.name, rows: g.rows.map((r) => [r.counter.name, ...values(r)]) })),
      total: [t('report.total'), ...values(total)],
    })
    saveFile(`notch-${type}-${start}.pdf`, pdf, 'application/pdf')
  }

  // Browsers propose the document title as the PDF file name.
  useEffect(() => {
    const before = document.title
    document.title = `Notch ${title}`
    return () => {
      document.title = before
    }
  }, [title])

  const cells = (r: { currentSum: number; previousSum: number; change: number | null }) => (
    <>
      <td className="strong">{num(r.currentSum)}</td>
      <td>{num(r.previousSum)}</td>
      <td>{percent(r.change)}</td>
    </>
  )

  return (
    <main className="screen report">
      <div className="no-print report-controls">
        <button type="button" className="button back" onClick={() => goBack('stats')}>
          <Icon name="left" /> {t('report.back')}
        </button>
        <Segmented
          label={t('report.type')}
          value={type}
          onChange={setType}
          options={(['month', 'quarter'] as const).map((v) => ({ value: v, label: t(`insights.${v}`) }))}
        />
        <select aria-label={t('report.period')} value={start} onChange={(e) => setChosen(e.target.value)}>
          {options.map((o) => (
            <option key={o} value={o}>{periodName(type, o)}</option>
          ))}
        </select>
        <button type="button" className="button primary" onClick={cannotPrint() ? sharePdf : () => window.print()}>
          {t(cannotPrint() ? 'report.pdf' : 'report.print')}
        </button>
      </div>

      <article className="card paper">
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
        {total.currentSum === 0 && <p>{t('report.empty')}</p>}
        <div className="scroll" tabIndex={0} role="group" aria-label={title}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t('csv.counter')}</th>
                {/* short names keep all four columns visible on a phone */}
                <th scope="col">{columns[0]}</th>
                <th scope="col">{columns[1]}</th>
                <th scope="col">
                  <abbr title={t('report.change')}>Δ</abbr>
                </th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.id}>
                <tr className="group-row">
                  <th scope="rowgroup" colSpan={4}>{g.name}</th>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.counter.id}>
                    <th scope="row">{r.counter.name}</th>
                    {cells(r)}
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot>
              <tr>
                <th scope="row">{t('report.total')}</th>
                {cells(total)}
              </tr>
            </tfoot>
          </table>
        </div>
      </article>
    </main>
  )
}
