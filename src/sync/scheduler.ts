/** Starts syncs on app events. No polling: at most one timer, and only for unsent changes. */
import { db } from '../db/db'
import { onLocalChange } from '../db/outbox'
import { decide, pushDelay, type SyncTimes, type Trigger } from '../domain/syncPolicy'
import { getSyncState, patchSyncState, runSync } from './engine'

async function times(): Promise<SyncTimes | undefined> {
  const state = await getSyncState()
  if (!state || state.error === 'gone') return undefined
  return { ...state, pending: (await db.outbox.count()) > 0, failed: state.error !== undefined, offline: state.error === 'offline' }
}

export function startAutoSync(): () => void {
  let timer: number | undefined
  let stopped = false

  const schedule = async () => {
    const state = await times()
    clearTimeout(timer)
    if (stopped || !state || document.visibilityState === 'hidden') return
    const delay = pushDelay(state, Date.now())
    if (delay !== undefined) timer = window.setTimeout(() => void run('timer'), delay + 500)
  }

  const run = async (trigger: Trigger) => {
    const state = await times()
    if (!state || stopped) return
    const action = decide(trigger, state, Date.now())
    if (action !== 'none') await runSync(action, { keepalive: trigger === 'hidden' })
    await schedule()
  }

  const onVisibility = () => void run(document.visibilityState === 'hidden' ? 'hidden' : 'open')
  const onOnline = () => void run('open')
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('online', onOnline)
  const unsubscribe = onLocalChange(() => void patchSyncState({ lastChangeAt: Date.now() }).then(schedule))
  void run('open')

  return () => {
    stopped = true
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('online', onOnline)
    unsubscribe()
  }
}
