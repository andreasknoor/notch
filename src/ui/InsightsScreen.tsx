import type { DayTotals } from '../domain/aggregate'
import { tableCsv } from '../domain/csv'
import { analyze, goalAttainment, heatmap, type Comparison, type Mode, type Range } from '../domain/insights'
import { addDays, localDayKey } from '../domain/time'
import type { Category, Counter } from '../domain/types'
import { useI18n } from '../i18n'
import { BarChart, Heatmap, ScrollEnd, Spark } from './charts'
import { Segmented } from './components'
import { saveFile } from './download'
import { navigate, useStored } from './hooks'
import { categoryColor, groupByCategory } from './insightsData'

type Props = {
  categories: Category[]
  counters: Counter[]
  totals: DayTotals
  today: string
  mode: Mode
  onMode: (mode: Mode) => void
}

// A half-typed year such as 0002 would create thousands of periods.
const validDay = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) && day >= '2000-01-01' && day <= '2100-12-31'

export function InsightsScreen({ categories, counters, totals, today, mode, onMode }: Props) {
  const { t, num, decimal, lang, periodLabel, dayRange, weekday, monthName } = useI18n()
  const [filter, setFilter] = useStored<string>('insights.counter', '')
  const [free, setFree] = useStored<Range>('insights.free', { from: addDays(today, -89), to: today })
  const range = validDay(free.from) && validDay(free.to) ? free : { from: addDays(today, -89), to: today }

  const groups = groupByCategory(categories, counters, t('list.noCategory'))
  const ordered = groups.flatMap((g) => g.counters)
  const everything = analyze(totals, ordered.map((c) => c.id), mode, today, range)
  // Archived counters stay as long as they contributed to the range.
  const listed = ordered.filter((c, i) => !c.archived || everything.rows[i]!.sum > 0)
  // The filter holds nothing (all), "cat:<id>" (a whole category) or a counter id.
  const category = filter.startsWith('cat:')
    ? groups.find((g) => `cat:${g.id}` === filter && g.counters.some((c) => listed.includes(c)))
    : undefined
  const selected = listed.find((c) => c.id === filter)
  const scope = selected ? [selected] : category ? listed.filter((c) => category.counters.includes(c)) : listed
  const ids = scope.map((c) => c.id)
  const result = selected || category ? analyze(totals, ids, mode, today, range) : everything

  const name = (c: Counter) => (c.archived ? t('insights.archived', { name: c.name }) : c.name)
  const labels = result.buckets.map((b) => periodLabel(result.granularity, b.from, today))
  const rows = scope.map((counter) => ({ counter, ...result.rows.find((r) => r.id === counter.id)! }))
  // the total starts and ends mid-period, which must not cut off the goal periods at its edges
  const goalRange = mode === 'total' ? { from: addDays(result.range.from, -31), to: addDays(today, 31) } : result.range
  const goals = goalAttainment(totals, scope, goalRange, today)
  const counterSeries = rows.map((r) => ({ id: r.counter.id, name: name(r.counter), color: r.counter.color, values: r.values }))
  const scopeName = selected ? name(selected) : category ? category.name : t('insights.allCounters')
  const scopeColor = selected?.color ?? (category ? categoryColor(categories, category.id) : 'var(--strong)')
  const { comparison, granularity } = result
  // Different things do not add up: without a filter every counter is shown by itself.
  const single = Boolean(selected || category)
  // the period that is still running, if the range reaches today
  const running = result.buckets.findIndex((b) => b.from <= today && today <= b.to)

  const change = (difference: number) =>
    difference > 0 ? `↑ +${num(difference)}` : difference < 0 ? `↓ −${num(-difference)}` : '± 0'
  /** what the running period is compared with, by name */
  const before = ({ previous, partial }: Comparison) => {
    if (mode === 'week') return partial ? t('kpi.prevWeekUntil', { day: weekday(previous.to) }) : t('kpi.prevWeek')
    if (mode === 'month') {
      const month = monthName(previous.from)
      return partial ? t('kpi.prevMonthUntil', { month, day: String(Number(previous.to.slice(8))) }) : month
    }
    return dayRange(previous.from, previous.to)
  }
  const goalNote = (c: Counter) => (c.goal ? t(`goal.note.${c.goal.period}`, { target: c.goal.target }) : '')
  const now = mode === 'week' || mode === 'month' ? t(`insights.soFar.${mode}`) : ''
  const context =
    mode === 'total'
      ? t('insights.context.total')
      : comparison && t('insights.context.compare', { now: now || dayRange(comparison.current.from, comparison.current.to), previous: before(comparison) })

  const exportCsv = () => {
    const head = [t('csv.counter'), t('csv.category'), ...result.buckets.map((b, i) => (result.granularity === 'day' ? b.from : `${labels[i]} (${b.from})`)), 'Σ']
    const body = rows.map((r) => ({
      labels: [r.counter.name, categories.find((c) => c.id === r.counter.categoryId)?.name ?? ''],
      values: [...r.values, r.sum],
    }))
    saveFile(`notch-${mode}-${localDayKey(new Date())}.csv`, '﻿' + tableCsv(head, body, lang), 'text/csv')
  }

  const kpis = single
    ? [
        ...(comparison
          ? [
              {
                label: now || t('kpi.compare'),
                value: num(comparison.currentSum),
                sub: `${before(comparison)}: ${num(comparison.previousSum)} · ${change(comparison.currentSum - comparison.previousSum)}`,
                wide: true,
              },
            ]
          : []),
        {
          label: mode === 'week' ? t('kpi.sumWeeks') : mode === 'month' ? t('kpi.sumMonths') : mode === 'total' ? t('kpi.sumTotal') : t('kpi.sum'),
          value: num(result.sum),
          sub: mode === 'total' || mode === 'free' ? dayRange(result.range.from, result.range.to) : '',
        },
        {
          label: t(`kpi.average.${granularity}`),
          value: decimal(result.average),
          sub: result.averageSkipsCurrent ? t(`kpi.without.${granularity}`) : '',
        },
        {
          label: t(`kpi.best.${granularity}`),
          value: result.best < 0 ? '–' : num(result.totals[result.best]!),
          sub: result.best < 0 ? '' : labels[result.best]!,
        },
        ...(goals.total
          ? [
              {
                label: t('kpi.goalReached'),
                value: t('kpi.reachedOf', goals),
                sub: selected ? goalNote(selected) : t('kpi.goalPeriods'),
              },
            ]
          : []),
      ]
    : []
  // an odd number of small cards: the last one takes the whole row
  const small = kpis.filter((k) => !('wide' in k)).length

  return (
    <main className="screen full">
      <header className="screen-head wrap">
        <h1>{t('insights.title')}</h1>
        {listed.length > 0 && (
          <>
            <button type="button" className="button" aria-label={t('insights.csvLabel')} onClick={exportCsv}>
              {t('insights.csv')}
            </button>
            <button type="button" className="button primary" onClick={() => navigate('report')}>
              {t('insights.report')}
            </button>
          </>
        )}
      </header>

      {listed.length === 0 ? (
        <p className="card muted">{t('insights.empty')}</p>
      ) : (
        <>
          <Segmented
            label={t('insights.mode')}
            value={mode}
            onChange={onMode}
            options={(['total', 'week', 'month', 'free'] as const).map((m) => ({ value: m, label: t(`insights.${m}`) }))}
          />
          {mode === 'free' && (
            <div className="date-range">
              {(['from', 'to'] as const).map((key) => (
                <label key={key}>
                  {t(`insights.${key}`)}
                  <input type="date" value={free[key]} onChange={(e) => setFree({ ...free, [key]: e.target.value })} />
                </label>
              ))}
            </div>
          )}

          <label className="filter">
            {t('insights.counter')}
            <span className="filter-field">
              <span className="dot mark" style={{ background: scopeColor }} />
              <select aria-label={t('insights.counter')} value={selected?.id ?? (category ? `cat:${category.id}` : '')} onChange={(e) => setFilter(e.target.value)}>
                <option value="">{t('insights.allCounters')}</option>
                {groups.map((g) => {
                  const options = g.counters.filter((c) => listed.includes(c))
                  return options.length > 0 ? (
                    <optgroup key={g.id} label={g.name}>
                      <option value={`cat:${g.id}`}>{t('insights.wholeCategory', { name: g.name })}</option>
                      {options.map((c) => (
                        <option key={c.id} value={c.id}>
                          {name(c)}
                        </option>
                      ))}
                    </optgroup>
                  ) : null
                })}
              </select>
            </span>
          </label>

          {single ? (
            <>
              <dl className="kpis">
                {kpis.map((k, i) => (
                  <div key={k.label} className={'wide' in k || (small % 2 === 1 && i === kpis.length - 1) ? 'card wide' : 'card'}>
                    <dt>{k.label}</dt>
                    <dd className="kpi-value">{k.value}</dd>
                    <dd>{k.sub}</dd>
                  </div>
                ))}
              </dl>

              <section className="card">
                <h2>{t('insights.trend')}</h2>
                <BarChart labels={labels} totals={result.totals} series={counterSeries} running={running} />
                {counterSeries.length > 1 && (
                  <ul className="legend" aria-label={t('insights.legend')}>
                    {counterSeries.map((entry) => (
                      <li key={entry.id}>
                        <span className="dot mark" style={{ background: entry.color }} />
                        {entry.name}
                      </li>
                    ))}
                  </ul>
                )}
                {running >= 0 && (
                  <p className="running-note">
                    <span className="partial" aria-hidden="true" />
                    {t('insights.running', { period: labels[running]! })}
                  </p>
                )}
              </section>
            </>
          ) : (
            <>
              <p className="context">
                {context} {t(`insights.bars.${granularity}`)}
              </p>
              {groups.map((group) => {
                const own = rows.filter((r) => group.counters.includes(r.counter))
                if (!own.length) return null
                return (
                  <section key={group.id} className="group">
                    <h2 className="sort-group">{group.name}</h2>
                    <ul className="per-counter">
                      {own.map((r) => {
                        const compared =
                          mode === 'total' ? null : analyze(totals, [r.counter.id], mode, today, range).comparison
                        const note = [
                          compared &&
                            `${change(compared.currentSum - compared.previousSum)} (${t('insights.before', { value: compared.previousSum })})`,
                          goalNote(r.counter),
                        ]
                        return (
                          <li key={r.counter.id}>
                            <div>
                              <div className="per-counter-name">
                                <span className="dot mark" style={{ background: r.counter.color }} />
                                {name(r.counter)}
                              </div>
                              <div className="per-counter-note">{note.filter(Boolean).join(' · ')}</div>
                            </div>
                            <Spark values={r.values} color={r.counter.color} running={running} />
                            <strong>{num(now && compared ? compared.currentSum : r.sum)}</strong>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )
              })}
            </>
          )}

          <section className="card">
            <h2>{t('insights.table')}</h2>
            <ScrollEnd label={t('insights.table')} signature={`${mode}${labels.join()}`}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('csv.counter')}</th>
                    {labels.map((l) => (
                      <th key={l} scope="col">{l}</th>
                    ))}
                    <th scope="col">Σ</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.counter.id}>
                      <th scope="row">
                        <span className="dot mark" style={{ background: r.counter.color }} />
                        {name(r.counter)}
                      </th>
                      {r.values.map((v, i) => (
                        <td key={labels[i]}>{num(v)}</td>
                      ))}
                      <td className="strong">{num(r.sum)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollEnd>
          </section>

          <section className="card">
            <h2>{t('insights.calendar', { name: scopeName })}</h2>
            <Heatmap
              cells={heatmap(totals, ids, result.range.to < today ? result.range.to : today)}
              color={scopeColor}
            />
            <p className="muted">{t('insights.calendarHint')}</p>
          </section>
        </>
      )}
    </main>
  )
}
