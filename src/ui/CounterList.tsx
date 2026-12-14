import { useEffect, useRef, useState } from 'react'
import { TAGLINE } from '../brand'
import { goalProgress, periodTotal, reachesGoal, type DayTotals, VIEWS, type View } from '../domain/aggregate'
import type { Category, Counter } from '../domain/types'
import { useI18n } from '../i18n'
import { Icon, Segmented } from './components'
import { DemoCard } from './devTools'
import { navigate, usePop, useStored } from './hooks'
import { groupByCategory } from './insightsData'
import * as repo from '../db/repo'
import { SortList } from './SortList'
import { useCount } from './counting'
import { Reached, Tally, useSweep } from './Delight'
import { UndoBar } from './UndoBar'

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
  /** ids of deleted counts, so that a tap undone elsewhere is not offered again */
  removed: ReadonlySet<string>
}

export function CounterList({ categories, counters, totals, today, period, onPeriod, selected, removed }: Props) {
  const { t, num } = useI18n()
  const [collapsed, setCollapsed] = useStored<string[]>('collapsed', [])

  const groups = groupByCategory(categories, counters, t('list.noCategory'))
  const [sorting, setSorting] = useState(false)
  const [view] = useStored<ListView>('view', 'normal')
  const compact = view === 'compact'
  const sortable = groups.some((g) => g.counters.length > 1)

  const count = useCount()
  const [recent, setRecent] = useState<{ counterId: string; taps: string[] }>()
  const [said, setSaid] = useState('')
  const taps = recent?.taps.filter((id) => !removed.has(id)) ?? []
  const counted = !sorting && taps.length ? counters.find((c) => c.id === recent?.counterId) : undefined

  const tap = (counter: Counter) => {
    const reached = reachesGoal(goalProgress(totals, counter, today), counter.step)
    const id = count(counter)
    setRecent((r) => ({ counterId: counter.id, taps: r?.counterId === counter.id ? [...r.taps, id] : [id] }))
    const counted = t('list.counted', { amount: `+${num(counter.step)}`, name: counter.name })
    setSaid(reached ? `${counted} ${t('goal.reached')}.` : counted)
  }
  const undo = () => {
    const id = taps.at(-1)
    if (!id || !counted) return
    void repo.deleteEvent(id)
    setRecent({ counterId: counted.id, taps: taps.slice(0, -1) })
    setSaid(t('list.undone', { amount: num(counted.step), name: counted.name }))
  }

  return (
    <main className={counted ? 'screen full with-snack' : 'screen full'}>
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
          <PeriodBar period={period} onPeriod={onPeriod} />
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
                      <CounterRow
                        key={counter.id}
                        {...{ counter, totals, today, period, selected, compact }}
                        taps={counted?.id === counter.id ? taps.length : 0}
                        onTap={() => tap(counter)}
                        // the detail view has its own undo
                        onOpen={() => setRecent(undefined)}
                      />
                    ))}
                  </div>
                )}
              </section>
            )
          })}
          <p className="hint">{t('list.tapHint')}</p>
        </>
      )}

      <p className="visually-hidden" role="status">
        {said}
      </p>
      {counted && <UndoBar counter={counted} taps={taps} onUndo={undo} onDone={() => setRecent(undefined)} />}
    </main>
  )
}

/** The period switch stays in view: the numbers below mean nothing without it. */
function PeriodBar({ period, onPeriod }: Pick<Props, 'period' | 'onPeriod'>) {
  const { t } = useI18n()
  const bar = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)

  useEffect(() => {
    const check = () => {
      const header = document.querySelector('.appbar')?.getBoundingClientRect().bottom ?? 0
      setStuck(window.scrollY > 0 && (bar.current?.getBoundingClientRect().top ?? Infinity) <= header + 1)
    }
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [])

  return (
    <div ref={bar} className={stuck ? 'period-bar stuck' : 'period-bar'}>
      <Segmented
        label={t('list.period')}
        value={period}
        onChange={onPeriod}
        options={VIEWS.map((p) => ({ value: p, label: t(`period.${p}`) }))}
      />
    </div>
  )
}

type RowProps = { counter: Counter; compact: boolean; taps: number; onTap: () => void; onOpen: () => void } & Pick<Props, 'totals' | 'today' | 'period' | 'selected'>

function CounterRow({ counter, totals, today, period, selected, compact, taps, onTap, onOpen }: RowProps) {
  const { t, num } = useI18n()
  const value = periodTotal(totals, counter.id, period, today)
  const goal = goalProgress(totals, counter, today)
  const pop = usePop<HTMLSpanElement>(value)
  const sweep = useSweep()
  const reached = !!goal && goal.value >= goal.target
  // the compact row has no room for the description
  const about = compact ? '' : counter.description
  const number = (
    <span ref={pop} className="counter-value">
      {num(value)}
    </span>
  )
  const step = counter.step > 1 && <span className="counter-step">+{num(counter.step)}</span>
  return (
    <div className={['counter', step && 'stepped', selected === counter.id && 'selected'].filter(Boolean).join(' ')} style={{ background: counter.color }}>
      <button
        type="button"
        className="counter-tap"
        aria-label={t('list.add', { name: counter.name, step: counter.step, value })}
        aria-describedby={about ? `about-${counter.id}` : undefined}
        onClick={() => {
          if (reachesGoal(goal, counter.step)) sweep.run()
          onTap()
        }}
      >
        {compact ? (
          <>
            <span className="counter-name">{counter.name}</span>
            <span className="counter-figures">
              {(step || goal) && (
                <span className="counter-meta">
                  {step}
                  {goal && (
                    <span className="counter-goal">
                      {reached ? (
                        <Reached text={t(`goal.short.${goal.period}`, { value: goal.value, target: goal.target })} />
                      ) : (
                        t(`goal.short.${goal.period}`, { value: goal.value, target: goal.target })
                      )}
                    </span>
                  )}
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
                  {reached ? (
                    <Reached text={t(`goal.${goal.period}`, { value: goal.value, target: goal.target })} />
                  ) : (
                    <>
                      <span className="bar">
                        <span style={{ width: `${goal.percent}%` }} />
                      </span>
                      {t(`goal.${goal.period}`, { value: goal.value, target: goal.target })}
                    </>
                  )}
                </span>
              )}
            </span>
            <span className="counter-figure">
              {number}
              {step}
            </span>
          </>
        )}
      </button>
      <button
        type="button"
        className="counter-open"
        aria-label={t('list.details', { name: counter.name })}
        aria-current={selected === counter.id ? 'true' : undefined}
        // switching between counters must not pile up history entries
        onClick={() => {
          onOpen()
          navigate(`counter/${counter.id}`, selected !== undefined)
        }}
      >
        <Icon name="right" />
      </button>
      {/* the compact row has no room for them */}
      {!compact && <Tally taps={taps} />}
      {sweep.light}
    </div>
  )
}
