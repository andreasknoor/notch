/**
 * Merging of records between devices. Every field carries its own timestamp
 * (`fieldStamps`), so two devices that change different fields of the same record both
 * keep their change. Only the same field changed twice is decided by the newer stamp,
 * ordered by the hybrid logical clock.
 */
export type Stamped = { updatedAt: string; fieldStamps?: Record<string, string> }

/** Newer-wins for a whole record; used where no field stamps exist (backup import). */
export const isNewer = (incoming: string, existing: string | undefined): boolean =>
  existing === undefined || incoming > existing

const META = new Set(['id', 'updatedAt', 'fieldStamps'])

const json = (value: unknown) => JSON.stringify(value) ?? ''

/**
 * A local change: sets `changes` and stamps those fields whose value really changes, so saving a
 * whole form does not overrule other devices on fields it left alone. The other fields keep their
 * stamps; a record without any gets its old `updatedAt` for them. Unchanged records stay as they are.
 */
export function patch<T extends Stamped>(existing: T, changes: Partial<Omit<T, 'updatedAt' | 'fieldStamps'>>, updatedAt: string): T {
  const current = existing as Record<string, unknown>
  const changed = Object.keys(changes).filter((key) => json(current[key]) !== json((changes as Record<string, unknown>)[key]))
  if (!changed.length) return existing
  const fieldStamps: Record<string, string> = {
    ...(existing.fieldStamps ??
      Object.fromEntries(Object.keys(existing).filter((k) => !META.has(k)).map((k) => [k, existing.updatedAt]))),
  }
  for (const key of changed) fieldStamps[key] = updatedAt
  return { ...existing, ...changes, updatedAt, fieldStamps }
}

/** Records written before field stamps existed count as one change of all their fields. */
const stampOf = (record: Stamped, key: string) => (record.fieldStamps ? (record.fieldStamps[key] ?? '') : record.updatedAt)


export type Merged<T> = {
  /** `both`: fields of each side survived, the record is new and must be sent again */
  outcome: 'remote' | 'local' | 'both'
  record: T
}

export function mergeRecords<T extends Stamped>(local: T, remote: T): Merged<T> {
  const a = local as Record<string, unknown> & Stamped
  const b = remote as Record<string, unknown> & Stamped
  const keys = new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(a.fieldStamps ?? {}), ...Object.keys(b.fieldStamps ?? {})])
  const merged: Record<string, unknown> = {}
  const fieldStamps: Record<string, string> = {}
  let fromLocal = false
  let fromRemote = false

  for (const key of keys) {
    if (META.has(key)) continue
    const [la, ra] = [stampOf(a, key), stampOf(b, key)]
    if (json(a[key]) === json(b[key])) {
      merged[key] = b[key]
      fieldStamps[key] = la > ra ? la : ra
      continue
    }
    // the same stamp cannot come from two devices, but two different values must still decide alike everywhere
    const localWins = la !== ra ? la > ra : json(a[key]) > json(b[key])
    merged[key] = localWins ? a[key] : b[key]
    fieldStamps[key] = localWins ? la : ra
    if (localWins) fromLocal = true
    else fromRemote = true
  }

  if (!fromLocal) {
    // nothing of the local record survives on its own: the newer record as a whole stays
    return fromRemote || isNewer(remote.updatedAt, local.updatedAt) ? { outcome: 'remote', record: remote } : { outcome: 'local', record: local }
  }
  // The local record wins, but the server keeps the remote one if that is stamped later as a
  // whole and would refuse the local one: then it has to go out again with a new stamp.
  if (!fromRemote && local.updatedAt > remote.updatedAt) return { outcome: 'local', record: local }
  const updatedAt = local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt
  return { outcome: 'both', record: { ...merged, id: b.id, updatedAt, fieldStamps } as unknown as T }
}
