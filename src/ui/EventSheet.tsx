import { useState, type FormEvent } from 'react'
import * as repo from '../db/repo'
import { localDayKey, toLocalIso } from '../domain/time'
import type { Counter, CountEvent } from '../domain/types'
import { useI18n } from '../i18n'
import { Sheet } from './components'

const toInput = (iso: string) => iso.slice(0, 16)

/** Backdate a count (no `event`) or edit an existing one. */
type Props = {
  counter: Counter
  event?: CountEvent
  onAdded: (day: string, amount: number) => void
  onClose: () => void
}

export function EventSheet({ counter, event, onAdded, onClose }: Props) {
  const { t } = useI18n()
  const [now] = useState(() => toInput(toLocalIso(new Date())))
  const initial = event ? toInput(event.at) : now
  const [when, setWhen] = useState(initial)
  const [amount, setAmount] = useState(String(counter.step))
  const [note, setNote] = useState(event?.note ?? '')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const date = new Date(when)
    if (event) {
      // An untouched time keeps its original offset (it may stem from another time zone).
      const at = when === initial ? undefined : toLocalIso(date)
      await repo.updateEvent(event.id, at ? { at, note } : { note })
    } else {
      await repo.backdate(counter.id, date, Number(amount), note)
      onAdded(localDayKey(date), Number(amount))
    }
    onClose()
  }

  return (
    <Sheet title={event ? t('event.title') : t('detail.backdate')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          {t('event.when')}
          <input
            type="datetime-local"
            required
            max={when === initial && event ? undefined : now}
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        </label>
        {!event && (
          <label>
            {t('event.amount')}
            <input
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={10000}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
        )}
        <label>
          {t('event.note')}
          <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="button-row">
          {event && (
            <button
              type="button"
              className="button danger"
              onClick={() => void repo.deleteEvent(event.id).then(onClose)}
            >
              {t('event.delete')}
            </button>
          )}
          <button type="submit" className="button primary">
            {t('common.save')}
          </button>
        </div>
      </form>
    </Sheet>
  )
}
