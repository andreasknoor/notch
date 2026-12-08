import type { ChangeStore, RowCounts } from './types.js'

/** For the dev server and tests. */
export function memoryStore(): ChangeStore {
  const seqs = new Map<string, number>()
  const rows = new Map<string, RowCounts>()
  const hits = new Map<string, number>()
  const known = new Set<string>()
  const strangers = new Map<number, number>()
  const windows = new Map<number, Set<number>>()
  return {
    async begin(account, minute) {
      const key = `${account}:${minute}`
      const requests = (hits.get(key) ?? 0) + 1
      hits.set(key, requests)
      const seq = seqs.get(account) ?? null
      return { requests, known: known.has(account), seq, rows: rows.get(account) ?? { counters: 0, events: 0 } }
    },
    async stranger(day) {
      const count = (strangers.get(day) ?? 0) + 1
      strangers.set(day, count)
      return count
    },
    async reserve(day, window, limit) {
      const taken = windows.get(day) ?? new Set<number>()
      windows.set(day, taken)
      if (!taken.has(window) && taken.size >= limit) return false
      taken.add(window)
      return true
    },
    async forgetSeq(account) {
      seqs.delete(account)
    },
    async finish(account, seq, added) {
      known.add(account)
      if (seq !== null) seqs.set(account, Math.max(seq, seqs.get(account) ?? 0))
      const current = rows.get(account) ?? { counters: 0, events: 0 }
      rows.set(account, { counters: current.counters + added.counters, events: current.events + added.events })
    },
    async remove(account) {
      known.delete(account)
      seqs.delete(account)
      rows.delete(account)
    },
  }
}
