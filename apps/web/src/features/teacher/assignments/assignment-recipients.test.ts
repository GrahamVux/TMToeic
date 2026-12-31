import type { ClassSummaryDto } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import {
  defaultRecipientsForClasses,
  summarizeRecipients,
  toRecipientPayload,
  validateRecipients,
} from './assignment-recipients'

function makeRoom(id: string, name: string, memberCount: number, activeMemberCount = memberCount, closedAt: string | null = null): ClassSummaryDto {
  return { id, name, memberCount, activeMemberCount, closedAt, teachers: [] }
}

describe('defaultRecipientsForClasses', () => {
  it('falls back to all when no open class exists', () => {
    expect(defaultRecipientsForClasses([makeRoom('c1', 'Đã đóng', 10, 10, '2026-12-01T00:00:00Z')])).toEqual({
      mode: 'all',
      classIds: [],
      studentIds: [],
    })
  })

  it('auto-selects the only open class when it has active students', () => {
    expect(defaultRecipientsForClasses([makeRoom('c1', 'TOEIC 650+', 20, 18)])).toEqual({
      mode: 'classes',
      classIds: ['c1'],
      studentIds: [],
    })
  })

  it('keeps classIds empty when multiple open classes exist so teacher picks intentionally', () => {
    expect(
      defaultRecipientsForClasses([makeRoom('c1', 'TOEIC 450+', 15), makeRoom('c2', 'TOEIC 650+', 20)]),
    ).toEqual({
      mode: 'classes',
      classIds: [],
      studentIds: [],
    })
  })
})

describe('validateRecipients & toRecipientPayload', () => {
  const rooms = [makeRoom('c1', 'TOEIC 450+', 15, 12), makeRoom('c2', 'Lớp trống', 2, 0)]

  it('validates empty class selection, empty-member class, and empty student selection', () => {
    expect(validateRecipients({ mode: 'classes', classIds: [], studentIds: [] }, rooms)).toBe('Chọn ít nhất một lớp để giao bài.')
    expect(validateRecipients({ mode: 'classes', classIds: ['c2'], studentIds: [] }, rooms)).toBe('Lớp đã chọn chưa có học viên đang hoạt động.')
    expect(validateRecipients({ mode: 'classes', classIds: ['c1'], studentIds: [] }, rooms)).toBeNull()

    expect(validateRecipients({ mode: 'students', classIds: [], studentIds: [] }, rooms)).toBe('Chọn ít nhất một học viên để giao bài.')
    expect(validateRecipients({ mode: 'students', classIds: [], studentIds: ['u1'] }, rooms)).toBeNull()

    expect(validateRecipients({ mode: 'all', classIds: [], studentIds: [] }, rooms)).toBeNull()
  })

  it('maps each mode to the exact API payload', () => {
    expect(toRecipientPayload({ mode: 'classes', classIds: ['c1', 'c2'], studentIds: ['u1'] })).toEqual({ classIds: ['c1', 'c2'] })
    expect(toRecipientPayload({ mode: 'students', classIds: ['c1'], studentIds: ['u1'] })).toEqual({ studentIds: ['u1'] })
    expect(toRecipientPayload({ mode: 'all', classIds: ['c1'], studentIds: ['u1'] })).toEqual({})
  })
})

describe('summarizeRecipients', () => {
  const rooms = [
    makeRoom('c1', 'TOEIC 450+', 15, 12),
    makeRoom('c2', 'TOEIC 650+', 20, 18),
    makeRoom('c3', 'TOEIC 800+', 10, 10),
  ]

  it('formats single class, multi class, individual students, and all students', () => {
    expect(summarizeRecipients({ mode: 'classes', classIds: ['c2'], studentIds: [] }, rooms)).toEqual({
      badge: '1 lớp · 18 HV',
      detail: 'Sẽ giao cho lớp TOEIC 650+ (18 học viên đang hoạt động).',
    })

    expect(summarizeRecipients({ mode: 'classes', classIds: ['c1', 'c2', 'c3'], studentIds: [] }, rooms)).toEqual({
      badge: '3 lớp · 40 HV',
      detail: 'Sẽ giao cho 3 lớp: TOEIC 450+, TOEIC 650+ và 1 lớp khác (40 học viên).',
    })

    expect(summarizeRecipients({ mode: 'students', classIds: [], studentIds: ['u1', 'u2'] }, rooms)).toEqual({
      badge: '2 học viên',
      detail: 'Sẽ giao cho 2 học viên đã chọn.',
    })

    expect(summarizeRecipients({ mode: 'all', classIds: [], studentIds: [] }, rooms, 40)).toEqual({
      badge: 'Tất cả · 40 HV',
      detail: 'Sẽ giao cho toàn bộ 40 học viên đang hoạt động.',
    })
  })
})
