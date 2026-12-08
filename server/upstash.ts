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
  const TWO_DAYS = 172_800
  const rowsKey = (account: string) => `notch:rows:${account}`

  return {
    async begin(account, minute) {
      const rate = `notch:rate:${account}:${minute}`
      const [requests, , seq, rows, known] = await run([
        ['INCR', rate],
        ['EXPIRE', rate, 120],
        ['ZSCORE', SEQ, account],
        ['HMGET', rowsKey(account), 'counters', 'events'],
        ['SISMEMBER', ACCOUNTS, account],
      ])
      const [counters, events] = rows as (string | null)[]
      return {
        requests: Number(requests),
        known: Number(known) === 1,
        seq: seq === null ? null : Number(seq),
        rows: { counters: Number(counters ?? 0), events: Number(events ?? 0) },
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
    async reserve(day, window, limit) {
      const key = `notch:windows:${day}`
      const [added, , size] = await run([
        ['SADD', key, window],
        ['EXPIRE', key, TWO_DAYS],
        ['SCARD', key],
      ])
      if (Number(added) === 0 || Number(size) <= limit) return true
      await run([['SREM', key, window]])
      return false
    },
    async forgetSeq(account) {
      await run([['ZREM', SEQ, account]])
    },
    async finish(account, seq, added) {
      const commands: Command[] = [['SADD', ACCOUNTS, account]]
      // GT: a slower concurrent request can never move the number backwards
      if (seq !== null) commands.push(['ZADD', SEQ, 'GT', seq, account])
      if (added.counters) commands.push(['HINCRBY', rowsKey(account), 'counters', added.counters])
      if (added.events) commands.push(['HINCRBY', rowsKey(account), 'events', added.events])
      await run(commands)
    },
    async remove(account) {
      await run([
        ['ZREM', SEQ, account],
        ['SREM', ACCOUNTS, account],
        ['DEL', rowsKey(account)],
      ])
    },
  }
}
