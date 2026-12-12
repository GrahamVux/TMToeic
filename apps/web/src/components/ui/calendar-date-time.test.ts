import { describe, expect, it } from 'vitest'
import { dateKey, formatReadable, formatValue, parseLocalValue } from './calendar-date-time'

describe('calendar-date-time helpers', () => {
  it('parses valid local datetime strings', () => {
    const res = parseLocalValue('2026-12-10T22:42')
    expect(dateKey(res.date)).toBe(20261110)
    expect(res.hour).toBe(22)
    expect(res.minute).toBe(42)
    expect(formatValue(res.date, res.hour, res.minute)).toBe('2026-12-10T22:42')
    expect(formatReadable(res.date, res.hour, res.minute)).toBe('T5, 10/12/2026 · 22:42')
  })

  it('falls back cleanly on empty, invalid, or rolled-over calendar dates', () => {
    const fixedNow = new Date(2026, 11, 7, 10, 30).getTime()
    const empty = parseLocalValue('', fixedNow)
    expect(formatValue(empty.date, empty.hour, empty.minute)).toBe('2026-12-10T10:30')

    const rollover = parseLocalValue('2026-02-31T12:00', fixedNow)
    expect(formatValue(rollover.date, rollover.hour, rollover.minute)).toBe('2026-12-10T10:30')
  })
})
