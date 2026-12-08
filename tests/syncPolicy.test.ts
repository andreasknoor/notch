import { describe, expect, it } from 'vitest'
import { decide, DEBOUNCE_MS, PUSH_INTERVAL_MS, pushDelay } from '../src/domain/syncPolicy'

const now = 100 * PUSH_INTERVAL_MS
const ago = (ms: number) => now - ms

describe('sync policy', () => {
  it('fetches on opening at most every 15 minutes', () => {
    expect(decide('open', { pending: false }, now)).toBe('pull')
    expect(decide('open', { pending: false, lastAttemptAt: ago(14 * 60_000) }, now)).toBe('none')
    expect(decide('hidden', { pending: false }, now)).toBe('none')
  })

  it('sends changes automatically at most every two hours', () => {
    const recent = { pending: true, lastPushAt: ago(60 * 60_000), lastAttemptAt: ago(60 * 60_000), lastChangeAt: ago(DEBOUNCE_MS) }
    expect(decide('hidden', recent, now)).toBe('none')
    expect(decide('timer', recent, now)).toBe('none')
    expect(pushDelay(recent, now)).toBe(60 * 60_000)
    const due = { ...recent, lastPushAt: ago(PUSH_INTERVAL_MS) }
    expect(decide('hidden', due, now)).toBe('push')
    expect(decide('timer', due, now)).toBe('push')
  })

  it('lets the timer wait until the changes have settled', () => {
    const busy = { pending: true, lastChangeAt: ago(30_000) }
    expect(decide('timer', busy, now)).toBe('none')
    expect(pushDelay(busy, now)).toBe(DEBOUNCE_MS - 30_000)
  })

  it('always sends on request', () => {
    expect(decide('manual', { pending: true, lastPushAt: now }, now)).toBe('push')
  })
})
