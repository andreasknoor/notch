import type { DayTotals } from '../domain/aggregate'
import { tableCsv } from '../domain/csv'
import { analyze, goalAttainment, heatmap, type Mode, type Range } from '../domain/insights'
import { addDays, localDayKey } from '../domain/time'
import type { Category, Counter } from '../domain/types'
import { useI18n } from '../i18n'
import { BarChart, Heatmap, ScrollEnd } from './charts'
import { Segmented } from './components'
import { saveFile } from './download'
import { navigate, useStored } from './hooks'
import { categoryColor, groupByCategory, seriesByCategory } from './insightsData'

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
  const { t, num, decimal, percent, share, lang, periodLabel, dayRange } = useI18n()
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
  const byCategory = seriesByCategory(categories, groups, counterSeries)
  // With many counters a stack per counter is unreadable, so "all" stacks categories.
  const series = !selected && !category && byCategory.length > 1 ? byCategory : counterSeries
  const scopeName = selected ? name(selected) : category ? category.name : t('insights.allCounters')
  const scopeColor = selected?.color ?? (category ? categoryColor(categories, category.id) : 'var(--strong)')
  const { comparison } = result

  const categorySums = groups
    .map((g) => ({
      id: g.id,
      name: g.name,
      sum: rows.filter((r) => g.counters.includes(r.counter)).reduce((a, r) => a + r.sum, 0),
    }))
    .filter((g) => rows.some((r) => (r.counter.categoryId ?? '') === g.id) || g.sum > 0)

  const exportCsv = () => {
    const head = [t('csv.counter'), t('csv.category'), ...result.buckets.map((b, i) => (result.granularity === 'day' ? b.from : `${labels[i]} (${b.from})`)), 'Σ']
    const body = rows.map((r) => ({
      labels: [r.counter.name, categories.find((c) => c.id === r.counter.categoryId)?.name ?? ''],
      values: [...r.values, r.sum],
    }))
    saveFile(`notch-${mode}-${localDayKey(new Date())}.csv`, '﻿' + tableCsv(head, body, lang), 'text/csv')
  }

  const kpis = [
    { label: t('kpi.sum'), value: num(result.sum), sub: dayRange(result.range.from, result.range.to) },
    {
      label: t('kpi.average'),
      value: decimal(result.average),
      sub: result.averageSkipsCurrent ? t('kpi.averageSub') : '',
    },
    {
      label: t('kpi.best'),
      value: result.best < 0 ? '–' : num(result.totals[result.best]!),
      sub: result.best < 0 ? '' : labels[result.best]!,
    },
    ...(comparison
      ? [
          {
            label: t('kpi.change'),
            value: percent(comparison.change),
            sub: t('kpi.changeSub', {
              current: dayRange(comparison.current.from, comparison.current.to),
              previous: dayRange(comparison.previous.from, comparison.previous.to),
            }),
            tone: comparison.change ? (comparison.change > 0 ? 'up' : 'down') : '',
          },
        ]
      : []),
    {
      label: t('kpi.goals'),
      value: goals.total ? share(goals.reached / goals.total) : '–',
      sub: goals.total ? t('kpi.goalsSub', goals) : t('kpi.noGoals'),
    },
  ]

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

          <dl className="kpis">
            {kpis.map((k) => (
              <div key={k.label} className="card">
                <dt>{k.label}</dt>
                <dd className={`kpi-value ${k.tone ?? ''}`}>{k.value}</dd>
                <dd>{k.sub}</dd>
              </div>
            ))}
          </dl>

          <section className="card">
            <h2>{t('insights.trend')}</h2>
            <BarChart labels={labels} totals={result.totals} series={series} />
            {series.length > 1 && (
              <ul className="legend" aria-label={t('insights.legend')}>
                {series.map((entry) => (
                  <li key={entry.id}>
                    <span className="dot mark" style={{ background: entry.color }} />
                    {entry.name}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="two-columns">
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
              <h2>{t('insights.categories')}</h2>
              {categorySums.map((c) => (
                <div key={c.id} className="share">
                  <div>
                    <span>{c.name}</span>
                    <strong>
                      {num(c.sum)} · {share(result.sum ? c.sum / result.sum : 0)}
                    </strong>
                  </div>
                  <div className="share-track">
                    <span style={{ width: `${result.sum ? (c.sum / result.sum) * 100 : 0}%` }} />
                  </div>
                </div>
              ))}
            </section>
          </div>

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
