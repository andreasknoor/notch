import { useEffect, useState } from 'react'
import * as repo from '../db/repo'
import { byTimeDesc, dayValue, goalProgress, inView, lastRecorded, periodTotal, reachesGoal, VIEWS, type DayTotals, type View } from '../domain/aggregate'
import type { Counter, CountEvent } from '../domain/types'
import { useI18n } from '../i18n'
import { ConfirmSheet, Icon, Segmented } from './components'
import { EventSheet } from './EventSheet'
import { useCount } from './counting'
import { Reached, useSweep } from './Delight'
import { goBack, navigate, usePop } from './hooks'

const PAGE = 20

/** the counter that just took the place of a reset one, for the notice after the switch */
let resetTo: string | undefined

type Props = {
  counter: Counter
  events: CountEvent[]
  totals: DayTotals
  today: string
  period: View
  onPeriod: (period: View) => void
  panel?: boolean
}

export function CounterDetail({ counter, events, totals, today, period, onPeriod, panel }: Props) {
  const { t, num, signed, when, day } = useI18n()
  /** a count just added that the number on screen does not include */
  const [added, setAdded] = useState<{ day: string; amount: number }>()
  const outside = added && !inView(added.day, period, today) ? added : undefined
  const [sheet, setSheet] = useState<{ event?: CountEvent }>()
  const [limit, setLimit] = useState(PAGE)
  const [confirmReset, setConfirmReset] = useState(false)
  const justReset = resetTo === counter.id
  useEffect(
    () => () => {
      if (resetTo === counter.id) resetTo = undefined
    },
    [counter.id],
  )

  const own = events.filter((e) => e.counterId === counter.id).sort(byTimeDesc)
  const last = lastRecorded(own)
  const value = periodTotal(totals, counter.id, period, today)
  const goal = goalProgress(totals, counter, today)
  const pop = usePop<HTMLDivElement>(value)
  const count = useCount()
  const sweep = useSweep()

  const Root = panel ? 'aside' : 'main'
  const reset = async () => {
    const next = await repo.resetCounter(counter.id, t('detail.resetName', { name: counter.name, date: day(today) }))
    if (!next) return
    resetTo = next
    // the old counter is archived: its page must not stay in the history
    navigate(`counter/${next}`, true)
  }

  return (
    <Root
      className={panel ? 'detail panel' : 'detail'}
      style={{ background: counter.color, color: '#fff' }}
      aria-label={panel ? counter.name : undefined}
      onKeyDown={panel ? (e) => e.key === 'Escape' && !sheet && goBack() : undefined}
    >
      <div className="detail-inner">
        <header className="detail-head">
          <button
            type="button"
            className="round on-color"
            aria-label={panel ? t('common.close') : t('common.back')}
            onClick={() => goBack()}
          >
            <Icon name={panel ? 'close' : 'left'} size={18} />
          </button>
          <div className="detail-title">
            <h1>{counter.name}</h1>
            {counter.description && <p className="counter-about">{counter.description}</p>}
          </div>
          <button type="button" className="pill" onClick={() => navigate(`counter/${counter.id}/edit`)}>
            {t('detail.edit')}
          </button>
        </header>

        <Segmented
          label={t('list.period')}
          value={period}
          onChange={onPeriod}
          options={VIEWS.map((v) => ({ value: v, label: t(`period.${v}`) }))}
        />
        <div ref={pop} className="detail-value" aria-live="polite">
          {num(value)}
        </div>
        <p role="status" className="detail-notice">
          {outside
            ? t('detail.outside', { amount: signed(outside.amount), date: day(outside.day), period: t(`period.${period}`) })
            : justReset && t('detail.resetDone')}
        </p>
        {goal && (
          <div className="goal center">
            {goal.value >= goal.target ? (
              <span className="swept">
                <Reached text={t(`goal.${goal.period}`, { value: goal.value, target: goal.target })} />
                {sweep.light}
              </span>
            ) : (
              <>
                <span className="bar">
                  <span style={{ width: `${goal.percent}%` }} />
                </span>
                {t(`goal.${goal.period}`, { value: goal.value, target: goal.target })}
              </>
            )}
          </div>
        )}

        <div className="detail-actions">
          <button type="button" className="pill" disabled={!last} onClick={() => void repo.undo(counter.id)}>
            {t('detail.undo')}
          </button>
          <button
            type="button"
            className="pill"
            aria-label={t('detail.minus')}
            disabled={dayValue(totals, counter.id, today) === 0}
            onClick={() => void repo.decrement(counter.id)}
          >
            −1
          </button>
          <button type="button" className="pill" onClick={() => setSheet({})}>
            {t('detail.backdate')}
          </button>
        </div>

        <button
          type="button"
          className="big-plus"
          style={{ color: counter.color }}
          aria-label={t('detail.add', { step: counter.step })}
          onClick={() => {
            if (reachesGoal(goal, counter.step)) sweep.run()
            count(counter)
          }}
        >
          +{num(counter.step)}
        </button>

        {last && <NoteForm key={last.id} event={last} />}

        <section className="history">
          <h2>{t('detail.recent')}</h2>
          {own.length === 0 && <p>{t('detail.noEvents')}</p>}
          <ul>
            {own.slice(0, limit).map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  aria-label={t('event.entry', { date: when(e.at), delta: signed(e.delta) })}
                  onClick={() => setSheet({ event: e })}
                >
                  <span>{when(e.at)}</span>
                  <span className="history-note">{e.note}</span>
                  <strong>{signed(e.delta)}</strong>
                </button>
              </li>
            ))}
          </ul>
          {own.length > limit && (
            <button type="button" className="pill" onClick={() => setLimit(limit + PAGE)}>
              {t('detail.more')}
            </button>
          )}
        </section>

        {own.length > 0 && (
          <div className="detail-reset">
            <button type="button" className="pill" onClick={() => setConfirmReset(true)}>
              {t('detail.reset')}
            </button>
          </div>
        )}
      </div>
      {sheet && (
        <EventSheet
          counter={counter}
          event={sheet.event}
          onAdded={(day, amount) => setAdded({ day, amount })}
          onClose={() => setSheet(undefined)}
        />
      )}
      {confirmReset && (
        <ConfirmSheet
          title={t('detail.resetTitle', { name: counter.name })}
          text={t('detail.resetConfirm', {
            total: num(periodTotal(totals, counter.id, 'total', today)),
            archived: t('detail.resetName', { name: counter.name, date: day(today) }),
          })}
          confirm={t('detail.reset')}
          onConfirm={() => void reset()}
          onClose={() => setConfirmReset(false)}
        />
      )}
    </Root>
  )
}

function NoteForm({ event }: { event: CountEvent }) {
  const { t } = useI18n()
  const [note, setNote] = useState(event.note ?? '')
  const unchanged = note.trim() === (event.note ?? '')
  return (
    <form
      className="note-form"
      onSubmit={(e) => {
        e.preventDefault()
        void repo.updateEvent(event.id, { note })
      }}
    >
      <input
        aria-label={t('detail.note')}
        placeholder={t('detail.note')}
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button type="submit" className="button primary" disabled={unchanged}>
        {t('common.save')}
      </button>
    </form>
  )
}
