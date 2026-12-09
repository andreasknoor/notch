import { describe, expect, it } from 'vitest'
import { nextHlc } from '../src/domain/hlc'
import { mergeRecords, patch, type Stamped } from '../src/domain/merge'

const t = (n: number) => `${String(n).padStart(15, '0')}-0000-node`
type Rec = Stamped & { id: string; name: string; color: string; order: number; goal?: number; deleted?: boolean }
const base: Rec = { id: 'c', name: 'Calls', color: '#2563EB', order: 0, updatedAt: t(1) }

describe('patch', () => {
  it('stamps only the changed fields and keeps the others at their old stamp', () => {
    const next = patch(base, { name: 'Meetings' }, t(5))
    expect(next).toMatchObject({ name: 'Meetings', updatedAt: t(5) })
    expect(next.fieldStamps).toEqual({ name: t(5), color: t(1), order: t(1) })
  })

  it('stamps only fields whose value changes, so a saved form leaves the others alone', () => {
    const next = patch(base, { name: 'Meetings', color: base.color, order: 0 }, t(5))
    expect(next.fieldStamps).toEqual({ name: t(5), color: t(1), order: t(1) })
  })

  it('leaves a record untouched when nothing changes', () => {
    expect(patch(base, { name: 'Calls' }, t(5))).toBe(base)
  })

  it('remembers when a field was removed', () => {
    const next = patch({ ...base, goal: 3 }, { goal: undefined }, t(5))
    expect(next.fieldStamps!.goal).toBe(t(5))
  })
})

describe('mergeRecords', () => {
  it('keeps the changes of both devices when they changed different fields', () => {
    const local = patch(base, { color: '#000000' }, t(3))
    const remote = patch(base, { name: 'Meetings' }, t(4))
    const { outcome, record } = mergeRecords(local, remote)
    expect(outcome).toBe('both')
    expect(record).toMatchObject({ name: 'Meetings', color: '#000000', updatedAt: t(4) })
  })

  it('lets the newer stamp win when the same field changed on both', () => {
    const local = patch(base, { name: 'Mine' }, t(6))
    const remote = patch(base, { name: 'Theirs' }, t(4))
    expect(mergeRecords(local, remote).outcome).toBe('local')
    expect(mergeRecords(remote, local).outcome).toBe('remote')
  })

  it('sends the local record again when it wins but the server holds a later one', () => {
    // the remote record is later as a whole, but only because of a field with the same value
    const local = patch(base, { color: '#000000' }, t(5))
    const remote = patch(base, { order: 0, name: 'Calls', step: 2 } as never, t(6))
    const same = { ...remote, step: undefined, fieldStamps: { ...remote.fieldStamps, step: t(1) } }
    const { outcome, record } = mergeRecords(local, same as Rec)
    expect(outcome).toBe('both')
    expect(record).toMatchObject({ color: '#000000' })
  })

  it('decides alike on both devices', () => {
    const a = patch(base, { color: '#000000' }, t(3))
    const b = patch(base, { name: 'Meetings', color: '#ffffff' }, t(4))
    const one = mergeRecords(a, b).record
    const two = mergeRecords(b, a).record
    expect(one).toEqual(two)
  })

  it('treats records without field stamps as one whole change, newer wins', () => {
    const remote = { ...base, name: 'Theirs', updatedAt: t(4) }
    expect(mergeRecords(base, remote).outcome).toBe('remote')
    expect(mergeRecords(remote, base).outcome).toBe('local')
  })

  it('does not bring back a field that the newer whole record dropped', () => {
    const local = { ...base, goal: 3 }
    const remote = { ...base, updatedAt: t(4) }
    const { outcome, record } = mergeRecords(local, remote)
    expect(outcome).toBe('remote')
    expect(record).not.toHaveProperty('goal')
  })

  it('keeps a deletion that is newer than an edit of another field', () => {
    const deleted = patch(base, { deleted: true }, t(5))
    const edited = patch(base, { name: 'Late edit' }, t(6))
    const { record } = mergeRecords(deleted, edited)
    expect(record).toMatchObject({ deleted: true, name: 'Late edit' })
  })
})

/** Several devices edit one record and sync in a random order; a server keeps the newer record, as the real one does. */
describe('many devices', () => {
  const FIELDS = ['name', 'color', 'order'] as const

  function simulate(seed: number, devices: number, rounds: number) {
    let state = seed
    const random = (n: number) => ((state = (state * 1664525 + 1013904223) >>> 0) % n)
    const nodes = Array.from({ length: devices }, (_, i) => `d${i}`)
    let server: Rec = base
    const copies: Rec[] = nodes.map(() => base)
    const clocks: (string | undefined)[] = nodes.map(() => undefined)
    let wall = 1_000
    /** the value with the highest stamp written to each field anywhere */
    const truth: Record<string, { stamp: string; value: unknown }> = {}

    const stamp = (d: number, seen?: string) => {
      const last = [clocks[d], seen].filter(Boolean).sort().at(-1)
      return (clocks[d] = nextHlc(last, nodes[d]!, (wall += random(3))))
    }
    const sync = (d: number) => {
      // push: the server keeps the newer record
      if (copies[d]!.updatedAt > server.updatedAt) server = copies[d]!
      // pull: merge what the server has; a combined record is sent again
      const { outcome, record } = mergeRecords(copies[d]!, server)
      if (outcome === 'remote') copies[d] = record
      else if (outcome === 'both') {
        copies[d] = { ...record, updatedAt: stamp(d, server.updatedAt) }
        server = copies[d]!
      }
      if (outcome !== 'local') clocks[d] = [clocks[d], server.updatedAt].filter(Boolean).sort().at(-1)
    }

    for (let round = 0; round < rounds; round++) {
      const d = random(devices)
      if (random(3) === 0) sync(d)
      else {
        const field = FIELDS[random(FIELDS.length)]!
        const value = field === 'order' ? random(100) : `${field}-${round}`
        const updatedAt = stamp(d)
        copies[d] = patch(copies[d]!, { [field]: value } as Partial<Rec>, updatedAt)
        if (!truth[field] || updatedAt > truth[field].stamp) truth[field] = { stamp: updatedAt, value }
      }
    }
    // everybody syncs until nothing moves
    for (let pass = 0; pass < 3; pass++) for (let d = 0; d < devices; d++) sync(d)
    return { server, copies, truth }
  }

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('converges with 5 devices and loses no field change (seed %i)', (seed) => {
    const { server, copies, truth } = simulate(seed, 5, 60)
    for (const copy of copies) expect(copy).toEqual(server)
    for (const field of FIELDS) {
      if (truth[field]) expect(server[field]).toEqual(truth[field].value)
    }
  })
})
