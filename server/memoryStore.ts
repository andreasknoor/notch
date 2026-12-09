import type { ChangeStore, RowCounts } from './types.js'

const NONE: RowCounts = { counters: 0, events: 0, categories: 0, bytes: 0 }

/** For the dev server and tests. */
export function memoryStore(): ChangeStore {
  const seqs = new Map<string, number>()
  const rows = new Map<string, RowCounts>()
  const hits = new Map<string, number>()
  const known = new Set<string>()
  const strangers = new Map<number, number>()
  const windows = new Map<string, Set<number>>()
  let totalBytes = 0
  const blocked = new Set<string>()
  const seen = new Map<string, number>()
  return {
    async begin(account, minute) {
      const key = `${account}:${minute}`
      const requests = (hits.get(key) ?? 0) + 1
      hits.set(key, requests)
      const seq = seqs.get(account) ?? null
      if (seen.has(account)) seen.set(account, minute)
      return { requests, blocked: blocked.has(account), known: known.has(account), seq, rows: rows.get(account) ?? { ...NONE }, totalBytes }
    },
    async stranger(day) {
      const count = (strangers.get(day) ?? 0) + 1
      strangers.set(day, count)
      return count
    },
    async reserve(account, day, window, limit, accountLimit) {
      const taken = (key: string) => windows.get(key) ?? windows.set(key, new Set()).get(key)!
      const [all, own] = [taken(`${day}`), taken(`${day}:${account}`)]
      if ((!all.has(window) && all.size >= limit) || (!own.has(window) && own.size >= accountLimit)) return false
      all.add(window)
      own.add(window)
      return true
    },
    async forgetSeq(account) {
      seqs.delete(account)
    },
    async finish(account, seq, added, minute) {
      known.add(account)
      seen.set(account, minute)
      if (seq !== null) seqs.set(account, Math.max(seq, seqs.get(account) ?? 0))
      const current = rows.get(account) ?? { ...NONE }
      rows.set(account, {
        counters: current.counters + added.counters,
        events: current.events + added.events,
        categories: current.categories + added.categories,
        bytes: current.bytes + added.bytes,
      })
      totalBytes += added.bytes
    },
    async remove(account) {
      known.delete(account)
      seqs.delete(account)
      totalBytes -= rows.get(account)?.bytes ?? 0
      rows.delete(account)
      seen.delete(account)
    },
    async block(account) {
      blocked.add(account)
    },
    async unblock(account) {
      blocked.delete(account)
    },
    async overview() {
      return { blocked: [...blocked], seen: new Map(seen) }
    },
  }
}
