import { describe, expect, it } from 'vitest'
import { decodeHlc, encodeHlc, nextHlc } from '../src/domain/hlc'

describe('hybrid logical clock', () => {
  it('uses the wall clock when it moves forward', () => {
    const a = nextHlc(undefined, 'n1', 1000)
    expect(decodeHlc(nextHlc(a, 'n1', 2000))).toEqual({ millis: 2000, counter: 0, node: 'n1' })
  })
  it('stays monotonic when the clock stands still or runs backwards', () => {
    const a = nextHlc(undefined, 'n1', 5000)
    const b = nextHlc(a, 'n1', 5000)
    const c = nextHlc(b, 'n1', 10)
    expect(b > a).toBe(true)
    expect(c > b).toBe(true)
  })
  it('orders after a stamp from a device whose clock is ahead', () => {
    const remote = encodeHlc({ millis: 9_000_000, counter: 3, node: 'other' })
    expect(nextHlc(remote, 'n1', 1000) > remote).toBe(true)
  })
  it('rolls over a full counter into the next millisecond', () => {
    const full = encodeHlc({ millis: 5, counter: 0xffff, node: 'n1' })
    expect(decodeHlc(nextHlc(full, 'n1', 5))).toEqual({ millis: 6, counter: 0, node: 'n1' })
  })
})
