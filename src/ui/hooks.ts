import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { localDayKey } from '../domain/time'

/** Today's date; follows midnight and returning from the background. */
export function useToday(): string {
  const [today, setToday] = useState(() => localDayKey(new Date()))
  useEffect(() => {
    let timer = 0
    const refresh = () => {
      clearTimeout(timer)
      const now = new Date()
      setToday(localDayKey(now))
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime() + 1000)
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return today
}

/** Small per-device view preferences (not part of the synced data). */
export function useStored<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`notch.${key}`)
      return raw === null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })
  return [
    value,
    (next: T) => {
      setValue(next)
      try {
        localStorage.setItem(`notch.${key}`, JSON.stringify(next))
      } catch {
        // storage full or blocked: the preference just does not persist
      }
    },
  ]
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('popstate', onChange)
  window.addEventListener('hashchange', onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener('hashchange', onChange)
  }
}

export const useRoute = (): string[] =>
  useSyncExternalStore(subscribe, () => location.hash).replace(/^#\/?/, '').split('/').filter(Boolean)

const depth = (): number => (history.state as { depth?: number } | null)?.depth ?? 0

export function navigate(path: string, replace = false) {
  const state = { depth: replace ? depth() : depth() + 1 }
  history[replace ? 'replaceState' : 'pushState'](state, '', `#/${path}`)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
  window.scrollTo(0, 0)
}

export function goBack(fallback = '') {
  if (depth() > 0) history.back()
  else navigate(fallback, true)
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => matchMedia(query).matches,
  )
}

/** Short pop animation whenever the value changes. */
export function usePop<E extends HTMLElement>(value: number) {
  const ref = useRef<E>(null)
  const previous = useRef(value)
  useEffect(() => {
    if (previous.current === value) return
    previous.current = value
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    ref.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], {
      duration: 220,
      easing: 'ease-out',
    })
  }, [value])
  return ref
}
