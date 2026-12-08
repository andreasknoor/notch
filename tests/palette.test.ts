import { describe, expect, it } from 'vitest'
import { MORE_COLORS, PALETTE } from '../src/domain/palette'

const ALL = [...PALETTE, ...MORE_COLORS]

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const luminance = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe('counter palette', () => {
  it('offers no colour twice', () => {
    expect(new Set(ALL.map((p) => p.value)).size).toBe(ALL.length)
  })

  it.each(ALL.map((p) => p.value))('%s passes WCAG AA with white text', (hex) => {
    const white = [255, 255, 255]
    expect(contrast(rgb(hex), white)).toBeGreaterThanOrEqual(4.5)
    // darkened surfaces on the coloured background (buttons, history card)
    expect(contrast(rgb(hex).map((v) => v * 0.82), white)).toBeGreaterThanOrEqual(4.5)
  })
})
