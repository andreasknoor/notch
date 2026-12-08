/** Sorting within a category: drag the handle, or use the arrow buttons. */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import * as repo from '../db/repo'
import type { Counter } from '../domain/types'
import { useI18n } from '../i18n'
import { Icon } from './components'

const moved = (ids: string[], from: number, to: number) => {
  const next = [...ids]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/** Distance from the screen edge at which dragging scrolls the page. */
const EDGE = 90
/** how far a picked up row may leave its list, so the limit of the category can be felt */
const OVERSHOOT = 10

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function SortList({ counters }: { counters: Counter[] }) {
  const { t } = useI18n()
  const list = useRef<HTMLUListElement>(null)
  /** the new order while dragging, and until the stored one has caught up */
  const [draft, setDraft] = useState<string[]>()
  const [dragged, setDragged] = useState<string>()
  const stop = useRef<() => void>(undefined)
  /** the picked up row: where it was grabbed, and where the pointer is */
  const hand = useRef<{ row: HTMLLIElement; grab: number; y: number }>(undefined)
  /** layout position of every row at the last render, to animate from */
  const places = useRef(new Map<string, number>())

  const stored = counters.map((c) => c.id)
  const storedKey = stored.join()
  useEffect(() => setDraft(undefined), [storedKey])
  useEffect(() => () => stop.current?.(), [])

  const shown = draft ? draft.flatMap((id) => counters.find((c) => c.id === id) ?? []) : counters
  // the next move starts from what is on screen, which may be ahead of what is stored
  const current = shown.map((c) => c.id)

  const save = (order: string[]) => {
    setDraft(order)
    void repo.reorderCounters(order)
  }

  /** Keeps the picked up row under the pointer, wherever the list currently has it. */
  function follow() {
    const held = hand.current
    const box = list.current?.getBoundingClientRect()
    if (!held || !box) return
    const { row, grab, y } = held
    const top = Math.min(Math.max(y - grab - box.top, -OVERSHOOT), box.height - row.offsetHeight + OVERSHOOT)
    row.style.transform = `translateY(${top - row.offsetTop}px) scale(1.03)`
  }

  // after a reorder, the other rows slide to their new place instead of jumping
  useLayoutEffect(() => {
    const rows = [...(list.current?.children ?? [])] as HTMLLIElement[]
    for (const row of rows) {
      const id = row.dataset.id!
      const before = places.current.get(id)
      places.current.set(id, row.offsetTop)
      if (before === undefined || before === row.offsetTop || row === hand.current?.row || still()) continue
      row.animate([{ transform: `translateY(${before - row.offsetTop}px)` }, { transform: 'none' }], {
        duration: 180,
        easing: 'ease-out',
      })
    }
    follow()
  })

  function start(event: ReactPointerEvent, id: string) {
    if (event.button !== 0) return
    event.preventDefault()
    const row = (event.target as Element).closest('li')!
    // end a slide that is still running, so that the row is where the layout says
    row.getAnimations().forEach((animation) => animation.cancel())
    hand.current = { row, grab: event.clientY - row.getBoundingClientRect().top, y: event.clientY }
    follow()
    let order = current
    setDragged(id)

    const move = (e: PointerEvent) => {
      const held = hand.current
      const box = list.current?.getBoundingClientRect()
      if (!held || !box) return
      held.y = e.clientY
      follow()
      // its place is after all rows whose middle lies above the middle of the held one;
      // layout positions, so that rows which are still sliding do not matter
      const middle = e.clientY - held.grab + held.row.offsetHeight / 2 - box.top
      const rows = [...list.current!.children] as HTMLLIElement[]
      const to = rows.filter((r) => r !== held.row && r.offsetTop + r.offsetHeight / 2 < middle).length
      const from = order.indexOf(id)
      if (to !== from) setDraft((order = moved(order, from, to)))
      if (e.clientY < EDGE) window.scrollBy(0, -12)
      else if (e.clientY > window.innerHeight - EDGE) window.scrollBy(0, 12)
    }
    const end = (e: PointerEvent) => {
      stop.current?.()
      // put it down: glide from where it was held into its place
      const held = hand.current?.row
      hand.current = undefined
      if (held) {
        const from = held.style.transform
        held.style.transform = ''
        if (!still()) held.animate([{ transform: from }, { transform: 'none' }], { duration: 160, easing: 'ease-out' })
      }
      setDragged(undefined)
      if (e.type !== 'pointerup') setDraft(draft)
      else if (order !== current) save(order)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    stop.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }

  return (
    <ul className="sort-list" ref={list}>
      {shown.map((counter, index) => (
        <li key={counter.id} data-id={counter.id} className={dragged === counter.id ? 'sort-row dragged' : 'sort-row'} style={{ background: counter.color }}>
          <span className="drag-handle" aria-hidden="true" onPointerDown={(e) => start(e, counter.id)}>
            <Icon name="grip" size={20} />
          </span>
          <span className="counter-name">{counter.name}</span>
          <button
            type="button"
            className="sort-button"
            disabled={index === 0}
            aria-label={t('list.moveUp', { name: counter.name })}
            onClick={() => save(moved(current, index, index - 1))}
          >
            <Icon name="up" />
          </button>
          <button
            type="button"
            className="sort-button"
            disabled={index === shown.length - 1}
            aria-label={t('list.moveDown', { name: counter.name })}
            onClick={() => save(moved(current, index, index + 1))}
          >
            <Icon name="down" />
          </button>
        </li>
      ))}
    </ul>
  )
}
