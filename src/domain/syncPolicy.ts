/**
 * When to talk to the server. Every wake-up of the database is expensive (spec 5a), so while
 * the app is open, local changes are sent automatically at most every two hours. Leaving the
 * app is the last chance a web app has to send (it cannot sync in the background), so then
 * pending changes go out if the last push is at least an hour ago (decided 9 Dec 2026, with the
 * acceptance criterion raised from 10 to 15 wake-ups a day).
 */
export const DEBOUNCE_MS = 2 * 60_000
export const PUSH_INTERVAL_MS = 2 * 60 * 60_000
export const LEAVE_PUSH_INTERVAL_MS = 60 * 60_000
export const PULL_INTERVAL_MS = 15 * 60_000

export type Trigger = 'open' | 'timer' | 'hidden' | 'manual'

export type SyncTimes = {
  /** local changes waiting to be sent */
  pending: boolean
  lastPushAt?: number
  lastAttemptAt?: number
  lastChangeAt?: number
  /** the last attempt did not get through */
  failed?: boolean
  /** the last attempt failed without reaching the server (no network) */
  offline?: boolean
}

const since = (time: number | undefined, now: number) => (time === undefined ? Infinity : now - time)

// After a failure, wait before trying again: retrying every few minutes would amount to polling.
// A successful attempt (such as fetching on opening) holds back nothing.
const backingOff = (s: SyncTimes, now: number) => s.failed === true && since(s.lastAttemptAt, now) < PULL_INTERVAL_MS

// A request that found no network never reached the server and woke no database. Opening the app
// or getting the network back retries it at once; only the timer keeps waiting, so that it does
// not spin while the device stays offline.
const retryNow = (trigger: Trigger, s: SyncTimes) => trigger === 'open' && s.failed === true && s.offline === true

const mayPush = (s: SyncTimes, now: number, interval: number, retry = false) =>
  s.pending && since(s.lastPushAt, now) >= interval && (retry || !backingOff(s, now))

/** "push" sends pending changes and fetches in the same request; "pull" only fetches. */
export function decide(trigger: Trigger, state: SyncTimes, now: number): 'push' | 'pull' | 'none' {
  if (trigger === 'manual') return 'push'
  if (trigger === 'hidden') return mayPush(state, now, LEAVE_PUSH_INTERVAL_MS) ? 'push' : 'none'
  const retry = retryNow(trigger, state)
  if (mayPush(state, now, PUSH_INTERVAL_MS, retry)) {
    // the timer waits for the changes to settle; opening the app does not
    if (trigger !== 'timer' || since(state.lastChangeAt, now) >= DEBOUNCE_MS) return 'push'
  }
  if (trigger === 'open' && (retry || since(state.lastAttemptAt, now) >= PULL_INTERVAL_MS)) return 'pull'
  return 'none'
}

/** Milliseconds until pending changes may be sent by the timer. */
export function pushDelay(state: SyncTimes, now: number): number | undefined {
  if (!state.pending) return undefined
  const due = Math.max(
    (state.lastChangeAt ?? 0) + DEBOUNCE_MS,
    (state.lastPushAt ?? -PUSH_INTERVAL_MS) + PUSH_INTERVAL_MS,
    state.failed ? (state.lastAttemptAt ?? -PULL_INTERVAL_MS) + PULL_INTERVAL_MS : 0,
  )
  return Math.max(0, due - now)
}
