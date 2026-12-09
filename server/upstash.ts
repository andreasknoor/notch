/** Upstash Redis over its REST API; one HTTP call per step, no client library. */
import type { ChangeStore } from './types.js'

type Command = (string | number)[]

export function upstashStore(url: string, token: string): ChangeStore {
  async function run(commands: Command[]): Promise<unknown[]> {
    const response = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(commands),
    })
    if (!response.ok) throw new Error(`upstash ${response.status}`)
    const results = (await response.json()) as { result?: unknown; error?: string }[]
    return results.map((r) => {
      if (r.error) throw new Error(`upstash ${r.error}`)
      return r.result
    })
  }

  const SEQ = 'notch:seq'
  const ACCOUNTS = 'notch:accounts'
  const BLOCKED = 'notch:blocked'
  const SEEN = 'notch:seen'
  const BYTES = 'notch:bytes'
  const TWO_DAYS = 172_800
  const rowsKey = (account: string) => `notch:rows:${account}`

  return {
    async begin(account, minute) {
      const rate = `notch:rate:${account}:${minute}`
      const [requests, , seq, rows, known, blocked, , total] = await run([
        ['INCR', rate],
        ['EXPIRE', rate, 120],
        ['ZSCORE', SEQ, account],
        ['HMGET', rowsKey(account), 'counters', 'events', 'categories', 'bytes'],
        ['SISMEMBER', ACCOUNTS, account],
        ['SISMEMBER', BLOCKED, account],
        // XX: only accounts that exist, so made-up keys leave nothing behind
        ['ZADD', SEEN, 'XX', minute, account],
        ['GET', BYTES],
      ])
      const [counters, events, categories, bytes] = rows as (string | null)[]
      return {
        requests: Number(requests),
        blocked: Number(blocked) === 1,
        known: Number(known) === 1,
        seq: seq === null ? null : Number(seq),
        rows: { counters: Number(counters ?? 0), events: Number(events ?? 0), categories: Number(categories ?? 0), bytes: Number(bytes ?? 0) },
        totalBytes: Number(total ?? 0),
      }
    },
    async stranger(day) {
      const key = `notch:strangers:${day}`
      const [count] = await run([
        ['INCR', key],
        ['EXPIRE', key, TWO_DAYS],
      ])
      return Number(count)
    },
    async reserve(account, day, window, limit, accountLimit) {
      const all = `notch:windows:${day}`
      const own = `notch:windows:${day}:${account}`
      const [addedAll, , sizeAll, addedOwn, , sizeOwn] = (await run([
        ['SADD', all, window],
        ['EXPIRE', all, TWO_DAYS],
        ['SCARD', all],
        ['SADD', own, window],
        ['EXPIRE', own, TWO_DAYS],
        ['SCARD', own],
      ])).map(Number)
      if ((addedAll === 0 || sizeAll! <= limit) && (addedOwn === 0 || sizeOwn! <= accountLimit)) return true
      // a refused window is given back, so it does not count
      const undo: Command[] = []
      if (addedAll === 1) undo.push(['SREM', all, window])
      if (addedOwn === 1) undo.push(['SREM', own, window])
      await run(undo)
      return false
    },
    async forgetSeq(account) {
      await run([['ZREM', SEQ, account]])
    },
    async finish(account, seq, added, minute) {
      const commands: Command[] = [
        ['SADD', ACCOUNTS, account],
        ['ZADD', SEEN, minute, account],
      ]
      // GT: a slower concurrent request can never move the number backwards
      if (seq !== null) commands.push(['ZADD', SEQ, 'GT', seq, account])
      for (const field of ['counters', 'events', 'categories', 'bytes'] as const) {
        if (added[field]) commands.push(['HINCRBY', rowsKey(account), field, added[field]])
      }
      if (added.bytes) commands.push(['INCRBY', BYTES, added.bytes])
      await run(commands)
    },
    async remove(account) {
      const [bytes] = await run([['HGET', rowsKey(account), 'bytes']])
      await run([
        ['DECRBY', BYTES, Number(bytes ?? 0)],
        ['ZREM', SEQ, account],
        ['SREM', ACCOUNTS, account],
        ['DEL', rowsKey(account)],
        ['ZREM', SEEN, account],
      ])
    },
    async block(account) {
      await run([['SADD', BLOCKED, account]])
    },
    async unblock(account) {
      await run([['SREM', BLOCKED, account]])
    },
    async overview() {
      const [blocked, scored] = (await run([
        ['SMEMBERS', BLOCKED],
        ['ZRANGE', SEEN, 0, -1, 'WITHSCORES'],
      ])) as [string[], string[]]
      const seen = new Map<string, number>()
      for (let i = 0; i < scored.length; i += 2) seen.set(scored[i]!, Number(scored[i + 1]))
      return { blocked, seen }
    },
  }
}
