import type { ChangeStore, RowCounts } from './types.js'

/** For the dev server and tests. */
export function memoryStore(): ChangeStore {
  const seqs = new Map<string, number>()
  const rows = new Map<string, RowCounts>()
  const hits = new Map<string, number>()
  return {
    async begin(account, minute) {
      const key = `${account}:${minute}`
      const requests = (hits.get(key) ?? 0) + 1
      hits.set(key, requests)
      return { requests, seq: seqs.get(account) ?? null, rows: rows.get(account) ?? { counters: 0, events: 0 } }
    },
    async forgetSeq(account) {
      seqs.delete(account)
    },
    async finish(account, seq, added) {
      if (seq !== null) seqs.set(account, Math.max(seq, seqs.get(account) ?? 0))
      const current = rows.get(account) ?? { counters: 0, events: 0 }
      rows.set(account, { counters: current.counters + added.counters, events: current.events + added.events })
    },
    async remove(account) {
      seqs.delete(account)
      rows.delete(account)
    },
  }
}
