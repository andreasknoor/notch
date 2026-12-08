/**
 * When to talk to the server. Every wake-up of the database is expensive (spec 5a), so
 * local changes are sent automatically at most every two hours.
 */
export const DEBOUNCE_MS = 2 * 60_000
export const PUSH_INTERVAL_MS = 2 * 60 * 60_000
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
}

const since = (time: number | undefined, now: number) => (time === undefined ? Infinity : now - time)

// After a failure, wait longer: retrying every two minutes would amount to polling.
const retryAfter = (s: SyncTimes) => (s.failed ? PULL_INTERVAL_MS : DEBOUNCE_MS)

const mayPush = (s: SyncTimes, now: number) =>
  s.pending && since(s.lastPushAt, now) >= PUSH_INTERVAL_MS && since(s.lastAttemptAt, now) >= retryAfter(s)

/** "push" sends pending changes and fetches in the same request; "pull" only fetches. */
export function decide(trigger: Trigger, state: SyncTimes, now: number): 'push' | 'pull' | 'none' {
  if (trigger === 'manual') return 'push'
  if (mayPush(state, now)) {
    // the timer waits for the changes to settle; opening and leaving the app do not
    if (trigger !== 'timer' || since(state.lastChangeAt, now) >= DEBOUNCE_MS) return 'push'
  }
  if (trigger === 'open' && since(state.lastAttemptAt, now) >= PULL_INTERVAL_MS) return 'pull'
  return 'none'
}

/** Milliseconds until pending changes may be sent by the timer. */
export function pushDelay(state: SyncTimes, now: number): number | undefined {
  if (!state.pending) return undefined
  const due = Math.max(
    (state.lastChangeAt ?? 0) + DEBOUNCE_MS,
    (state.lastPushAt ?? -PUSH_INTERVAL_MS) + PUSH_INTERVAL_MS,
    (state.lastAttemptAt ?? -retryAfter(state)) + retryAfter(state),
  )
  return Math.max(0, due - now)
}
