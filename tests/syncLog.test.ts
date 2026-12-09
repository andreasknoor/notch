import { describe, expect, it } from 'vitest'
import { addEntry, emptyEntry, LOG_SIZE, mergeInto, sentKind, tally } from '../src/domain/syncLog'

describe('sync log', () => {
  it('tells new, changed and deleted records apart', () => {
    expect(sentKind('event', { createdAt: 'a', updatedAt: 'a' })).toBe('added')
    expect(sentKind('event', { createdAt: 'a', updatedAt: 'b' })).toBe('changed')
    expect(sentKind('event', { createdAt: 'a', updatedAt: 'b', deleted: true })).toBe('deleted')
    expect(sentKind('counter', { name: 'x' })).toBe('added')
    expect(sentKind('counter', { name: 'x', fieldStamps: {} })).toBe('changed')
    expect(sentKind('settings', {})).toBe('changed')
  })

  it('adds up counts per kind and per counter over several requests', () => {
    const entry = emptyEntry('sync', 1)
    tally(entry.sent, 'event', 'added', 'c1')
    tally(entry.sent, 'event', 'added', 'c1')
    const received = emptyEntry('sync', 1).received
    tally(received, 'event', 'deleted', 'c2')
    mergeInto(entry, received, { merged: 1, skipped: 0, restored: 0 })
    mergeInto(entry, received, { merged: 0, skipped: 2, restored: 0 })
    expect(entry.sent).toEqual({ counts: { event: { added: 2 } }, byCounter: { c1: 2 } })
    expect(entry.received).toEqual({ counts: { event: { deleted: 2 } }, byCounter: { c2: 2 } })
    expect(entry).toMatchObject({ merged: 1, skipped: 2 })
  })

  it('keeps only syncs that exchanged something, newest first, up to a limit', () => {
    let log = addEntry([], emptyEntry('sync', 1))
    expect(log).toEqual([])
    for (let i = 0; i < LOG_SIZE + 3; i++) {
      const entry = emptyEntry('sync', i)
      tally(entry.sent, 'counter', 'added')
      log = addEntry(log, entry)
    }
    expect(log).toHaveLength(LOG_SIZE)
    expect(log[0]!.at).toBe(LOG_SIZE + 2)
  })
})
