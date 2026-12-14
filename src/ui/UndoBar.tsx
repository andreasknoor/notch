/** After a tap on the list: what was counted, and a way back. */
import { useEffect, useRef, useState } from 'react'
import type { Counter } from '../domain/types'
import { useI18n } from '../i18n'

const SHOWN_FOR = 6000

type Props = {
  counter: Counter
  /** the taps on this counter that can still be undone, the last one at the end */
  taps: string[]
  onUndo: () => void
  onDone: () => void
}

export function UndoBar({ counter, taps, onUndo, onDone }: Props) {
  const { t, num } = useI18n()
  const bar = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState(false)
  const done = useRef(onDone)
  done.current = onDone

  // every tap starts the time again; it stands still while the bar is in use
  const latest = taps.join()
  useEffect(() => {
    if (held) return
    const timer = setTimeout(() => done.current(), SHOWN_FOR)
    return () => clearTimeout(timer)
  }, [latest, held])

  const amount = `+${num(taps.length * counter.step)}`
  return (
    <div
      ref={bar}
      className="snack"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => bar.current?.querySelector(':focus-visible') && setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="snack-dot" style={{ background: counter.color }} />
      <b>{amount}</b>
      <span className="snack-name">{counter.name}</span>
      <button type="button" aria-label={t('list.undoTap', { amount: `+${num(counter.step)}`, name: counter.name })} onClick={onUndo}>
        {t('detail.undo')}
      </button>
    </div>
  )
}
