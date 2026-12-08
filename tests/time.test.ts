import { describe, expect, it } from 'vitest'
import { addDays, dayKeyOf, isoWeek, localDayKey, periodRange, toLocalIso } from '../src/domain/time'

describe('isoWeek', () => {
  it.each([
    ['2026-01-01', 2026, 1],
    ['2025-12-29', 2026, 1],
    ['2026-12-31', 2026, 53],
    ['2027-01-03', 2026, 53],
    ['2027-01-04', 2027, 1],
    ['2024-12-30', 2025, 1],
    ['2026-12-08', 2026, 50],
  ])('%s → %i-W%i', (day, year, week) => {
    expect(isoWeek(day)).toEqual({ year, week })
  })
})

describe('periodRange', () => {
  it('runs weeks from Monday to Sunday', () => {
    expect(periodRange('week', '2026-12-13')).toEqual({ from: '2026-12-07', to: '2026-12-13' })
    expect(periodRange('week', '2026-12-07')).toEqual({ from: '2026-12-07', to: '2026-12-13' })
  })
  it('spans a year boundary', () => {
    expect(periodRange('week', '2027-01-01')).toEqual({ from: '2026-12-28', to: '2027-01-03' })
  })
  it('handles month lengths including leap years', () => {
    expect(periodRange('month', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(periodRange('month', '2026-12-31')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })
})

describe('local time', () => {
  it('keeps the recorded wall-clock day regardless of the offset', () => {
    expect(dayKeyOf('2026-12-08T23:30:00-08:00')).toBe('2026-12-08')
    expect(dayKeyOf('2026-12-08T00:15:00+09:00')).toBe('2026-12-08')
  })
  it('round-trips through toLocalIso', () => {
    const date = new Date(2026, 6, 1, 0, 5, 9)
    const iso = toLocalIso(date)
    expect(iso).toMatch(/^2026-07-01T00:05:09[+-]\d\d:\d\d$/)
    expect(Date.parse(iso)).toBe(date.getTime())
    expect(localDayKey(date)).toBe('2026-07-01')
  })
  it('adds days across DST changes', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26')
  })
})
