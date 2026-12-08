/** Every colour keeps at least 4.5:1 against white text (checked in tests/palette.test.ts). */
export const PALETTE = [
  { value: '#2563EB', key: 'blue' },
  { value: '#0F766E', key: 'teal' },
  { value: '#15803D', key: 'green' },
  { value: '#4D7C0F', key: 'olive' },
  { value: '#B45309', key: 'amber' },
  { value: '#0E7490', key: 'cyan' },
  { value: '#BE123C', key: 'red' },
  { value: '#BE185D', key: 'pink' },
  { value: '#7C3AED', key: 'violet' },
  { value: '#475569', key: 'slate' },
] as const

/** The second set, behind "more colours" in the counter form. */
export const MORE_COLORS = [
  { value: '#4338CA', key: 'indigo' },
  { value: '#1E3A8A', key: 'navy' },
  { value: '#0369A1', key: 'sky' },
  { value: '#14532D', key: 'forest' },
  { value: '#854D0E', key: 'gold' },
  { value: '#C2410C', key: 'rust' },
  { value: '#7F1D1D', key: 'maroon' },
  { value: '#86198F', key: 'plum' },
  { value: '#9D4D6C', key: 'mauve' },
  { value: '#57534E', key: 'stone' },
] as const
