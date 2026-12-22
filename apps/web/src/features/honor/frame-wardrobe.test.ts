import type { PointLedgerEntryDto } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import {
  filterCatalogFrames,
  filterPointLedger,
  formatFrameExpiry,
  getCatalogFramesForRole,
  parsePetTab,
  summarizePointLedger,
} from './frame-wardrobe.utils'

describe('frame-wardrobe.utils', () => {
  it('filters staff-only frames out for students and keeps them for staff', () => {
    const studentFrames = getCatalogFramesForRole('STUDENT')
    expect(studentFrames.some((f) => f.category === 'STAFF')).toBe(false)
    expect(studentFrames.length).toBeGreaterThan(0)

    const teacherFrames = getCatalogFramesForRole('TEACHER')
    const adminFrames = getCatalogFramesForRole('ADMIN')
    expect(teacherFrames.some((f) => f.category === 'STAFF')).toBe(true)
    expect(adminFrames.some((f) => f.category === 'STAFF')).toBe(true)
  })

  it('filters catalog frames by ALL, UNLOCKED, and category', () => {
    const frames = getCatalogFramesForRole('STUDENT')
    const unlocked = new Set(['none', 'mint-ring', 'streak-7'])

    expect(filterCatalogFrames(frames, 'ALL', unlocked, false)).toHaveLength(frames.length)
    expect(filterCatalogFrames(frames, 'UNLOCKED', unlocked, false).map((f) => f.id)).toEqual([
      'none',
      'mint-ring',
      'streak-7',
    ])
    expect(filterCatalogFrames(frames, 'UNLOCKED', unlocked, true)).toHaveLength(frames.length)
    expect(filterCatalogFrames(frames, 'STREAK', unlocked, false).every((f) => f.category === 'STREAK')).toBe(true)
  })

  it('formats permanent, multi-day, hours-only, and expired frame expiries', () => {
    const now = new Date('2026-12-23T00:00:00.000Z').getTime()
    expect(formatFrameExpiry(null, now)).toBeNull()

    const multiDay = new Date(now + (3 * 86_400_000 + 5 * 3_600_000)).toISOString()
    expect(formatFrameExpiry(multiDay, now)).toEqual({
      full: 'Còn 3 ngày 5 giờ',
      short: '3N 5g',
      expired: false,
    })

    const hoursOnly = new Date(now + 4 * 3_600_000).toISOString()
    expect(formatFrameExpiry(hoursOnly, now)).toEqual({
      full: 'Còn 4 giờ',
      short: '4g',
      expired: false,
    })

    const past = new Date(now - 60_000).toISOString()
    expect(formatFrameExpiry(past, now)).toEqual({
      full: 'Đã hết hạn',
      short: 'Hết hạn',
      expired: true,
    })
  })

  it('summarizes and filters point ledger entries', () => {
    const ledger: PointLedgerEntryDto[] = [
      { id: '1', delta: 100, reason: 'Top 1 Tuần', source: 'AUTO_WEEK', createdAt: '2026-12-20T00:00:00.000Z' },
      { id: '2', delta: -40, reason: 'Đổi Trứng Hiếm', source: 'PET_SHOP', createdAt: '2026-12-21T00:00:00.000Z' },
      { id: '3', delta: 30, reason: 'Streak 7 ngày', source: 'STREAK', createdAt: '2026-12-22T00:00:00.000Z' },
    ]

    expect(summarizePointLedger(ledger)).toEqual({ totalEarned: 130, totalSpent: 40 })
    expect(filterPointLedger(ledger, 'ALL')).toHaveLength(3)
    expect(filterPointLedger(ledger, 'IN').map((l) => l.id)).toEqual(['1', '3'])
    expect(filterPointLedger(ledger, 'OUT').map((l) => l.id)).toEqual(['2'])
  })

  it('parses pet tab query params safely', () => {
    expect(parsePetTab('shop')).toBe('shop')
    expect(parsePetTab('incubators')).toBe('incubators')
    expect(parsePetTab('quests')).toBe('quests')
    expect(parsePetTab('garden')).toBe('garden')
    expect(parsePetTab('unknown')).toBe('garden')
    expect(parsePetTab(null)).toBe('garden')
  })
})
