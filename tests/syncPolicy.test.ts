import { describe, expect, it } from 'vitest'
import { decide, DEBOUNCE_MS, LEAVE_PUSH_INTERVAL_MS, PULL_INTERVAL_MS, PUSH_INTERVAL_MS, pushDelay } from '../src/domain/syncPolicy'

const now = 100 * PUSH_INTERVAL_MS
const ago = (ms: number) => now - ms

describe('sync policy', () => {
  it('fetches on opening at most every 15 minutes', () => {
    expect(decide('open', { pending: false }, now)).toBe('pull')
    expect(decide('open', { pending: false, lastAttemptAt: ago(14 * 60_000) }, now)).toBe('none')
    expect(decide('hidden', { pending: false }, now)).toBe('none')
  })

  it('sends changes automatically at most every two hours while the app is open', () => {
    const recent = { pending: true, lastPushAt: ago(60 * 60_000), lastAttemptAt: ago(60 * 60_000), lastChangeAt: ago(DEBOUNCE_MS) }
    expect(decide('open', recent, now)).toBe('pull')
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

  it('sends pending changes on leaving the app if the last push is an hour ago', () => {
    const left = { pending: true, lastPushAt: ago(LEAVE_PUSH_INTERVAL_MS), lastChangeAt: ago(5_000) }
    expect(decide('hidden', left, now)).toBe('push')
    expect(decide('hidden', { ...left, lastPushAt: ago(LEAVE_PUSH_INTERVAL_MS - 60_000) }, now)).toBe('none')
    expect(decide('hidden', { ...left, pending: false }, now)).toBe('none')
  })

  it('does not let fetching on opening hold back sending on leaving', () => {
    // opened a minute ago (fetch), counted, and left
    const quick = { pending: true, lastPushAt: ago(PUSH_INTERVAL_MS * 3), lastAttemptAt: ago(60_000), lastChangeAt: ago(10_000) }
    expect(decide('hidden', quick, now)).toBe('push')
  })

  it('waits 15 minutes after a failed attempt', () => {
    const failed = { pending: true, failed: true, lastAttemptAt: ago(60_000), lastChangeAt: ago(DEBOUNCE_MS) }
    expect(decide('hidden', failed, now)).toBe('none')
    expect(decide('timer', failed, now)).toBe('none')
    expect(pushDelay(failed, now)).toBe(PULL_INTERVAL_MS - 60_000)
    expect(decide('hidden', { ...failed, lastAttemptAt: ago(PULL_INTERVAL_MS) }, now)).toBe('push')
  })

  it('retries at once on opening or reconnecting after a request found no network', () => {
    const offline = { pending: true, failed: true, offline: true, lastPushAt: ago(PUSH_INTERVAL_MS), lastAttemptAt: ago(60_000), lastChangeAt: ago(DEBOUNCE_MS) }
    expect(decide('open', offline, now)).toBe('push')
    expect(decide('open', { ...offline, pending: false }, now)).toBe('pull')
    // the timer keeps waiting, so it does not spin while the device stays offline
    expect(decide('timer', offline, now)).toBe('none')
    expect(pushDelay(offline, now)).toBe(PULL_INTERVAL_MS - 60_000)
    // a failure at the server still holds back opening
    expect(decide('open', { ...offline, offline: false }, now)).toBe('none')
  })
})
