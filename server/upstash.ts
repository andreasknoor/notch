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
  const rowsKey = (account: string) => `notch:rows:${account}`

  return {
    async begin(account, minute) {
      const rate = `notch:rate:${account}:${minute}`
      const [requests, , seq, rows] = await run([
        ['INCR', rate],
        ['EXPIRE', rate, 120],
        ['ZSCORE', SEQ, account],
        ['HMGET', rowsKey(account), 'counters', 'events'],
      ])
      const [counters, events] = rows as (string | null)[]
      return {
        requests: Number(requests),
        seq: seq === null ? null : Number(seq),
        rows: { counters: Number(counters ?? 0), events: Number(events ?? 0) },
      }
    },
    async forgetSeq(account) {
      await run([['ZREM', SEQ, account]])
    },
    async finish(account, seq, added) {
      const commands: Command[] = []
      // GT: a slower concurrent request can never move the number backwards
      if (seq !== null) commands.push(['ZADD', SEQ, 'GT', seq, account])
      if (added.counters) commands.push(['HINCRBY', rowsKey(account), 'counters', added.counters])
      if (added.events) commands.push(['HINCRBY', rowsKey(account), 'events', added.events])
      if (commands.length) await run(commands)
    },
    async remove(account) {
      await run([
        ['ZREM', SEQ, account],
        ['DEL', rowsKey(account)],
      ])
    },
  }
}
