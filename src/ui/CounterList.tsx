import { useState } from 'react'
import { TAGLINE } from '../brand'
import { goalProgress, periodTotal, type DayTotals, VIEWS, type View } from '../domain/aggregate'
import type { Category, Counter } from '../domain/types'
import { useI18n } from '../i18n'
import { Icon, Segmented } from './components'
import { DemoCard } from './devTools'
import { navigate, usePop, useStored } from './hooks'
import { groupByCategory } from './insightsData'
import * as repo from '../db/repo'
import { SortList } from './SortList'
import { useCount } from './counting'

/** row height of the counter list, chosen per device in the settings */
export type ListView = 'normal' | 'compact'

type Props = {
  categories: Category[]
  counters: Counter[]
  totals: DayTotals
  today: string
  period: View
  onPeriod: (period: View) => void
  /** counter whose detail panel is open beside the list */
  selected?: string
}

export function CounterList({ categories, counters, totals, today, period, onPeriod, selected }: Props) {
  const { t, num } = useI18n()
  const [collapsed, setCollapsed] = useStored<string[]>('collapsed', [])

  const groups = groupByCategory(categories, counters, t('list.noCategory'))
  const [sorting, setSorting] = useState(false)
  const [view] = useStored<ListView>('view', 'normal')
  const compact = view === 'compact'
  const sortable = groups.some((g) => g.counters.length > 1)

  return (
    <main className="screen full">
      <header className="screen-head">
        <h1>{t('list.title')}</h1>
        {sortable && (
          <button type="button" className="button" onClick={() => setSorting(!sorting)}>
            {sorting ? t('list.sortDone') : t('list.sort')}
          </button>
        )}
        <button type="button" className="round primary phone-only" aria-label={t('list.new')} onClick={() => navigate('new')}>
          <Icon name="plus" size={20} />
        </button>
      </header>

      {counters.length === 0 ? (
        <div className="card empty">
          <p className="claim" lang="en">
            {TAGLINE}
          </p>
          <h2>{t('list.emptyTitle')}</h2>
          <p>{t('list.emptyText')}</p>
          <button type="button" className="button primary" onClick={() => navigate('new')}>
            {t('list.new')}
          </button>
          {DemoCard && <DemoCard loaded={false} />}
        </div>
      ) : sorting ? (
        <>
          <p className="hint">{t('list.sortHint')}</p>
          {groups.map((group) => (
            <section key={group.id} className="group">
              <h2 className="sort-group">{group.name}</h2>
              <SortList items={group.counters} onReorder={repo.reorderCounters} />
            </section>
          ))}
        </>
      ) : (
        <>
          <Segmented
            label={t('list.period')}
            value={period}
            onChange={onPeriod}
            options={VIEWS.map((p) => ({ value: p, label: t(`period.${p}`) }))}
          />
          {groups.map((group) => {
            const open = !collapsed.includes(group.id)
            const sum = group.counters.reduce((s, c) => s + periodTotal(totals, c.id, period, today), 0)
            return (
              <section key={group.id} className="group">
                <button
                  type="button"
                  className="group-head"
                  aria-expanded={open}
                  onClick={() =>
                    setCollapsed(open ? [...collapsed, group.id] : collapsed.filter((id) => id !== group.id))
                  }
                >
                  <span className={open ? 'chevron' : 'chevron closed'}>
                    <Icon name="down" size={12} />
                  </span>
                  <span className="group-name">{group.name}</span>
                  <span aria-label={t('list.sum', { value: sum })}>Σ {num(sum)}</span>
                </button>
                {open && (
                  <div className={compact ? 'counter-grid compact' : 'counter-grid'}>
                    {group.counters.map((counter) => (
                      <CounterRow key={counter.id} {...{ counter, totals, today, period, selected, compact }} />
                    ))}
                  </div>
                )}
              </section>
            )
          })}
          <p className="hint">{t('list.tapHint')}</p>
        </>
      )}
    </main>
  )
}

type RowProps = { counter: Counter; compact: boolean } & Pick<Props, 'totals' | 'today' | 'period' | 'selected'>

function CounterRow({ counter, totals, today, period, selected, compact }: RowProps) {
  const { t, num } = useI18n()
  const value = periodTotal(totals, counter.id, period, today)
  const goal = goalProgress(totals, counter, today)
  const pop = usePop<HTMLSpanElement>(value)
  const count = useCount()
  // the compact row has no room for the description
  const about = compact ? '' : counter.description
  const number = (
    <span ref={pop} className="counter-value">
      {num(value)}
    </span>
  )
  return (
    <div className={selected === counter.id ? 'counter selected' : 'counter'} style={{ background: counter.color }}>
      <button
        type="button"
        className="counter-tap"
        aria-label={t('list.add', { name: counter.name, step: counter.step, value })}
        aria-describedby={about ? `about-${counter.id}` : undefined}
        onClick={() => count(counter)}
      >
        {compact ? (
          <>
            <span className="counter-name">{counter.name}</span>
            <span className="counter-figures">
              {goal && (
                <span className="counter-goal">
                  {num(goal.value)}/{num(goal.target)}
                </span>
              )}
              {number}
            </span>
            {goal && <span className="counter-line" style={{ width: `${goal.percent}%` }} />}
          </>
        ) : (
          <>
            <span className="counter-info">
              <span className="counter-name">{counter.name}</span>
              {about && (
                <span id={`about-${counter.id}`} className="counter-about">
                  {about}
                </span>
              )}
              {goal && (
                <span className="goal">
                  <span className="bar">
                    <span style={{ width: `${goal.percent}%` }} />
                  </span>
                  {t(`goal.${goal.period}`, { value: goal.value, target: goal.target })}
                </span>
              )}
            </span>
            {number}
          </>
        )}
      </button>
      <button
        type="button"
        className="counter-open"
        aria-label={t('list.details', { name: counter.name })}
        aria-current={selected === counter.id ? 'true' : undefined}
        // switching between counters must not pile up history entries
        onClick={() => navigate(`counter/${counter.id}`, selected !== undefined)}
      >
        <Icon name="right" />
      </button>
    </div>
  )
}
