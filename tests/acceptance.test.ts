/**
 * Spec 5a: a day with 30 counts on one device and occasional use of a second one
 * must cause at most 15 wake-ups of the database, and at most 20 if the second device is opened
 * every half hour (both 10 until 9 Dec 2026, when leaving the app started to send hourly). Uses the real policy and API.
 */
import { describe, expect, it } from 'vitest'
import { handleSync } from '../server/handler'
import { memoryStore } from '../server/memoryStore'
import { pgliteDatabase } from '../server/pglite'
import type { Change, SyncResponse } from '../src/domain/protocol'
import { generateKey } from '../src/domain/syncKey'
import { decide, pushDelay, type SyncTimes, type Trigger } from '../src/domain/syncPolicy'

const MINUTE = 60_000
const SUSPEND_AFTER = 5 * MINUTE

async function simulate(countTimes: number[], secondDeviceOpens: number[]) {
  const pg = await pgliteDatabase()
  let now = 0
  let lastQuery = -Infinity
  let wakeUps = 0
  const services = {
    store: memoryStore(),
    now: () => now,
    db: {
      transaction: (statements: Parameters<typeof pg.transaction>[0]) => {
        if (now - lastQuery > SUSPEND_AFTER) wakeUps++
        lastQuery = now
        return pg.transaction(statements)
      },
    },
  }
  const key = generateKey()

  const device = (id: string) => {
    const state: SyncTimes & { cursor: number; outbox: Change[] } = { cursor: 0, outbox: [], pending: false }
    const request = async (changes: Change[], create = false) => {
      const response = await handleSync(
        new Request('http://test/api/sync', {
          method: 'POST',
          headers: { authorization: `Bearer ${key}` },
          body: JSON.stringify({ device: id, cursor: state.cursor, changes, create }),
        }),
        services,
      )
      state.lastAttemptAt = now
      if (response.status === 200) state.cursor = ((await response.json()) as SyncResponse).cursor
    }
    return {
      state,
      request,
      async trigger(trigger: Trigger) {
        const action = decide(trigger, state, now)
        if (action === 'none') return
        const changes = action === 'push' ? state.outbox : []
        await request(changes)
        if (action === 'push') {
          state.outbox = []
          state.pending = false
          state.lastPushAt = now
        }
      },
      count(n: number) {
        state.outbox.push({ entity: 'event', id: `${id}-${n}`, updatedAt: String(now).padStart(12, '0'), data: { n } })
        state.pending = true
        state.lastChangeAt = now
      },
    }
  }

  const phone = device('phone')
  const laptop = device('laptop')
  await phone.request([], true)
  await laptop.request([])
  // the day starts after the setup, with a sleeping database
  now = 8 * 60 * MINUTE
  wakeUps = 0
  lastQuery = -Infinity

  const actions = [
    ...countTimes.map((at, n) => ({ at, run: async () => {
      await phone.trigger('open')
      phone.count(n)
      // the app stays in the foreground long enough for the timer, if one is due
      const delay = pushDelay(phone.state, now)!
      if (delay <= 3 * MINUTE) {
        now += delay
        await phone.trigger('timer')
      }
      now += MINUTE
      await phone.trigger('hidden')
    } })),
    ...secondDeviceOpens.map((at) => ({ at, run: () => laptop.trigger('open') })),
  ].sort((a, b) => a.at - b.at)

  for (const action of actions) {
    now = Math.max(now, action.at * MINUTE)
    await action.run()
  }
  return { wakeUps, unsent: phone.state.outbox.length }
}

const hours = (h: number) => h * 60

describe('database wake-ups per day', () => {
  it('stays within 15 for 30 counts spread over ten hours and five visits on a second device', async () => {
    const counts = Array.from({ length: 30 }, (_, i) => hours(8.5) + i * 20)
    const visits = [9, 11, 13.2, 16, 19].map(hours)
    const result = await simulate(counts, visits)
    expect(result.wakeUps).toBeGreaterThan(0)
    expect(result.wakeUps).toBeLessThanOrEqual(15)
  }, 30_000)

  // the extreme case: every push of the counting device is fetched by the other one soon after
  it('stays within 20 when the second device is opened every half hour', async () => {
    const counts = Array.from({ length: 30 }, (_, i) => hours(8.5) + i * 20)
    const visits = Array.from({ length: 24 }, (_, i) => hours(8.75) + i * 30)
    expect((await simulate(counts, visits)).wakeUps).toBeLessThanOrEqual(20)
  }, 30_000)
})
