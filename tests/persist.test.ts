import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isPersisted, requestPersistence } from '../src/db/persist'

let granted = false
const persist = vi.fn(async () => granted)

beforeEach(() => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v) })
  vi.stubGlobal('navigator', { storage: { persist, persisted: async () => granted } })
  vi.useFakeTimers()
  persist.mockClear()
  granted = false
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('persistent storage', () => {
  it('asks, and after a refusal only again a week later', async () => {
    await requestPersistence()
    await requestPersistence()
    expect(persist).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(8 * 86_400_000)
    await requestPersistence()
    expect(persist).toHaveBeenCalledTimes(2)
  })

  it('does not ask when it is already granted', async () => {
    granted = true
    await requestPersistence()
    expect(persist).not.toHaveBeenCalled()
    expect(await isPersisted()).toBe(true)
  })

  it('stays silent where the browser has no such function', async () => {
    vi.stubGlobal('navigator', {})
    await requestPersistence()
    expect(await isPersisted()).toBeUndefined()
  })
})
