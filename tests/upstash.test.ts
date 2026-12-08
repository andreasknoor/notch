/** The Redis adapter against a stand-in for the commands it uses; nothing leaves the machine. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { upstashStore } from '../server/upstash'

const data = new Map<string, any>()
const at = <T>(key: string, empty: () => T): T => {
  if (!data.has(key)) data.set(key, empty())
  return data.get(key) as T
}
const set = (key: string) => at(key, () => new Set<string>())
const map = (key: string) => at(key, () => new Map<string, number>())

function execute([name, key, ...args]: string[]): unknown {
  switch (name) {
    case 'INCR':
      data.set(key!, (data.get(key!) ?? 0) + 1)
      return data.get(key!)
    case 'EXPIRE':
      return 1
    case 'DEL':
      return Number(data.delete(key!))
    case 'SADD': {
      const added = Number(!set(key!).has(args[0]!))
      set(key!).add(args[0]!)
      return added
    }
    case 'SREM':
      return Number(set(key!).delete(args[0]!))
    case 'SCARD':
      return set(key!).size
    case 'SISMEMBER':
      return Number(set(key!).has(args[0]!))
    case 'ZSCORE':
      return map(key!).has(args[0]!) ? String(map(key!).get(args[0]!)) : null
    case 'ZADD': {
      const flag = args.length === 3 ? args[0] : undefined
      const [score, member] = args.slice(-2) as [string, string]
      const current = map(key!).get(member)
      if (flag === 'XX' && current === undefined) return 0
      map(key!).set(member, flag === 'GT' ? Math.max(Number(score), current ?? 0) : Number(score))
      return 1
    }
    case 'SMEMBERS':
      return [...set(key!)]
    case 'ZRANGE':
      return [...map(key!)].flatMap(([member, score]) => [member, String(score)])
    case 'ZREM':
      return Number(map(key!).delete(args[0]!))
    case 'HMGET':
      return args.map((field) => (map(key!).has(field) ? String(map(key!).get(field)) : null))
    case 'HINCRBY':
      map(key!).set(args[0]!, (map(key!).get(args[0]!) ?? 0) + Number(args[1]))
      return map(key!).get(args[0]!)
    default:
      throw new Error(`unexpected command ${name}`)
  }
}

beforeAll(() => {
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const commands = JSON.parse(init.body as string) as (string | number)[][]
    return Response.json(commands.map((c) => ({ result: execute(c.map(String)) })))
  })
})
afterAll(() => vi.unstubAllGlobals())

describe('upstash store', () => {
  const store = upstashStore('https://redis.invalid', 'token')

  it('knows an account after it was finished, until it is removed', async () => {
    expect(await store.begin('a', 1)).toEqual({ requests: 1, blocked: false, known: false, seq: null, rows: { counters: 0, events: 0 } })
    await store.finish('a', 7, { counters: 1, events: 2 }, 1)
    await store.finish('a', 3, { counters: 0, events: 0 }, 1)
    expect(await store.begin('a', 1)).toEqual({ requests: 2, blocked: false, known: true, seq: 7, rows: { counters: 1, events: 2 } })
    await store.forgetSeq('a')
    expect(await store.begin('a', 1)).toMatchObject({ known: true, seq: null })
    await store.remove('a')
    expect(await store.begin('a', 1)).toMatchObject({ known: false })
  })

  it('keeps blocks and the last request of known accounts only', async () => {
    await store.begin('stranger', 5)
    await store.finish('b', null, { counters: 0, events: 0 }, 5)
    await store.begin('b', 9)
    await store.block('b')
    expect(await store.begin('b', 9)).toMatchObject({ blocked: true })
    expect(await store.overview()).toEqual({ blocked: ['b'], seen: new Map([['b', 9]]) })
    await store.remove('b')
    expect((await store.overview()).blocked).toEqual(['b'])
    await store.unblock('b')
    expect(await store.overview()).toEqual({ blocked: [], seen: new Map() })
  })

  it('counts unknown keys and hands out database windows up to the limit', async () => {
    expect([await store.stranger(1), await store.stranger(1), await store.stranger(2)]).toEqual([1, 2, 1])
    expect(await store.reserve(1, 10, 2)).toBe(true)
    expect(await store.reserve(1, 11, 2)).toBe(true)
    expect(await store.reserve(1, 12, 2)).toBe(false)
    // a refused window is not kept, and taken ones stay usable
    expect(await store.reserve(1, 12, 2)).toBe(false)
    expect(await store.reserve(1, 11, 2)).toBe(true)
    expect(await store.reserve(2, 12, 2)).toBe(true)
  })
})
