import { describe, expect, it } from 'vitest'
import { dictionaries, translator } from '../src/i18n'

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()

describe('i18n', () => {
  it('has the same keys and placeholders in both languages', () => {
    const { de, en } = dictionaries
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort())
    for (const key of Object.keys(de) as (keyof typeof de)[]) {
      expect(placeholders(en[key]), key).toEqual(placeholders(de[key]))
    }
  })
  it('formats numbers and wall-clock times per language', () => {
    expect(translator('de').num(1234.5)).toBe('1.234,5')
    expect(translator('en').num(1234.5)).toBe('1,234.5')
    expect(translator('en').when('2020-03-05T23:45:00-08:00')).toContain('Mar 5, 2020')
  })
})
