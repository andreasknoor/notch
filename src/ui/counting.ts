/**
 * A tap must show at once. Storing it is quick, but reading all counts back takes
 * noticeably long after years of use, so the numbers include the tap until then.
 */
import { createContext, useContext, useEffect, useState } from 'react'
import * as repo from '../db/repo'
import { toLocalIso } from '../domain/time'
import type { Counter, CountEvent } from '../domain/types'
import { playClick } from './sound'

/** Counts one step (with an optional note) and returns the id of the new record, so that this very tap can be undone. */
export const CountContext = createContext<(counter: Counter, note?: string) => string>(() => '')

export const useCount = () => useContext(CountContext)

const NONE: CountEvent[] = []

export function useCounting(stored: CountEvent[] | undefined) {
  const [taps, setTaps] = useState<CountEvent[]>(NONE)

  // forget a tap as soon as its record shows up among the stored ones
  useEffect(() => {
    setTaps((current) => {
      const open = current.filter((tap) => !stored?.some((e) => e.id === tap.id))
      return open.length === current.length ? current : open
    })
  }, [stored])

  const count = (counter: Counter, note?: string) => {
    playClick()
    const id = crypto.randomUUID()
    const tap = { id, counterId: counter.id, delta: counter.step, at: toLocalIso(new Date()), note: note?.trim() || undefined, createdAt: '', updatedAt: '' }
    setTaps((current) => [...current, tap])
    void repo.count(counter.id, id, note).catch((error: unknown) => {
      // not stored: take the number back, and let the error banner report it
      setTaps((current) => current.filter((t) => t.id !== id))
      throw error
    })
    return id
  }

  // a record can be stored a moment before the effect above has run
  const unsaved = taps.filter((tap) => !stored?.some((e) => e.id === tap.id))
  return { count, unsaved }
}
