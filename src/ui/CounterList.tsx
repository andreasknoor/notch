import * as repo from '../db/repo'
import { goalProgress, periodTotal, type DayTotals } from '../domain/aggregate'
import type { Period } from '../domain/time'
import type { Category, Counter } from '../domain/types'
import { useI18n } from '../i18n'
import { Icon, Segmented } from './components'
import { DemoCard } from './devTools'
import { navigate, usePop, useStored } from './hooks'
import { groupByCategory } from './insightsData'

type Props = {
  categories: Category[]
  counters: Counter[]
  totals: DayTotals
  today: string
  period: Period
  onPeriod: (period: Period) => void
  /** counter whose detail panel is open beside the list */
  selected?: string
}

export function CounterList({ categories, counters, totals, today, period, onPeriod, selected }: Props) {
  const { t, num } = useI18n()
  const [collapsed, setCollapsed] = useStored<string[]>('collapsed', [])

  const groups = groupByCategory(categories, counters, t('list.noCategory'))

  return (
    <main className="screen full">
      <header className="screen-head">
        <h1>{t('list.title')}</h1>
        <button type="button" className="round primary phone-only" aria-label={t('list.new')} onClick={() => navigate('new')}>
          <Icon name="plus" size={20} />
        </button>
      </header>

      {counters.length === 0 ? (
        <div className="card empty">
          <h2>{t('list.emptyTitle')}</h2>
          <p>{t('list.emptyText')}</p>
          <button type="button" className="button primary" onClick={() => navigate('new')}>
            {t('list.new')}
          </button>
          {DemoCard && <DemoCard loaded={false} />}
        </div>
      ) : (
        <>
          <Segmented
            label={t('list.period')}
            value={period}
            onChange={onPeriod}
            options={(['day', 'week', 'month'] as const).map((p) => ({ value: p, label: t(`period.${p}`) }))}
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
                  <div className="counter-grid">
                    {group.counters.map((counter) => (
                      <CounterRow key={counter.id} {...{ counter, totals, today, period, selected }} />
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

type RowProps = { counter: Counter } & Pick<Props, 'totals' | 'today' | 'period' | 'selected'>

function CounterRow({ counter, totals, today, period, selected }: RowProps) {
  const { t, num } = useI18n()
  const value = periodTotal(totals, counter.id, period, today)
  const goal = goalProgress(totals, counter, today)
  const pop = usePop<HTMLSpanElement>(value)
  return (
    <div className={selected === counter.id ? 'counter selected' : 'counter'} style={{ background: counter.color }}>
      <button
        type="button"
        className="counter-tap"
        aria-label={t('list.add', { name: counter.name, step: counter.step, value })}
        onClick={() => void repo.count(counter.id)}
      >
        <span className="counter-info">
          <span className="counter-name">{counter.name}</span>
          {goal && (
            <span className="goal">
              <span className="bar">
                <span style={{ width: `${goal.percent}%` }} />
              </span>
              {t(`goal.${goal.period}`, { value: goal.value, target: goal.target })}
            </span>
          )}
        </span>
        <span ref={pop} className="counter-value">
          {num(value)}
        </span>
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
