/**
 * Hybrid Logical Clock. Encoded as "<millis>-<counter>-<node>" with fixed widths,
 * so plain string comparison yields the causal order used for last-write-wins.
 */
export type Hlc = { millis: number; counter: number; node: string }

const MAX_COUNTER = 0xffff

export function encodeHlc({ millis, counter, node }: Hlc): string {
  return `${String(millis).padStart(15, '0')}-${counter.toString(16).padStart(4, '0')}-${node}`
}

export function decodeHlc(value: string): Hlc {
  const [millis = '', counter = '', ...node] = value.split('-')
  return { millis: Number(millis), counter: parseInt(counter, 16), node: node.join('-') }
}

/**
 * Next stamp for a local change. Strictly greater than `last`, even if the wall clock
 * stands still or runs backwards. `last` may stem from another device.
 */
export function nextHlc(last: string | undefined, node: string, now: number): string {
  const prev = last ? decodeHlc(last) : undefined
  if (!prev || now > prev.millis) return encodeHlc({ millis: now, counter: 0, node })
  if (prev.counter >= MAX_COUNTER) return encodeHlc({ millis: prev.millis + 1, counter: 0, node })
  return encodeHlc({ millis: prev.millis, counter: prev.counter + 1, node })
}
