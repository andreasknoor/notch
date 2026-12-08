/** Sorting within a category: drag the handle, or use the arrow buttons. */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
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

export function SortList({ counters }: { counters: Counter[] }) {
  const { t } = useI18n()
  const list = useRef<HTMLUListElement>(null)
  /** the new order while dragging, and until the stored one has caught up */
  const [draft, setDraft] = useState<string[]>()
  const [dragged, setDragged] = useState<string>()
  const stop = useRef<() => void>(undefined)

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

  function start(event: ReactPointerEvent, id: string) {
    if (event.button !== 0) return
    event.preventDefault()
    let order = current
    setDragged(id)

    const move = (e: PointerEvent) => {
      const rows = [...(list.current?.children ?? [])]
      // the first row whose middle is below the pointer; past the last one, the end
      const below = rows.findIndex((row) => {
        const box = row.getBoundingClientRect()
        return e.clientY < box.top + box.height / 2
      })
      const from = order.indexOf(id)
      const to = below < 0 ? rows.length - 1 : below > from ? below - 1 : below
      if (to !== from) setDraft((order = moved(order, from, to)))
      if (e.clientY < EDGE) window.scrollBy(0, -12)
      else if (e.clientY > window.innerHeight - EDGE) window.scrollBy(0, 12)
    }
    const end = (e: PointerEvent) => {
      stop.current?.()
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
        <li key={counter.id} className={dragged === counter.id ? 'sort-row dragged' : 'sort-row'} style={{ background: counter.color }}>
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
