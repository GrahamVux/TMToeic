import type { AssignmentDto } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import {
  buildAssignmentStatusTabs,
  extendDueLocalInput,
  filterAndSortAssignments,
  formatAssignmentDueLine,
  getAssignmentCardBadge,
} from './assignment-management'

const NOW = new Date('2026-12-31T13:00:00+07:00').getTime()

function makeAssignment(patch: Partial<AssignmentDto> = {}): AssignmentDto {
  return {
    id: 'a-1',
    kind: 'EXAM',
    title: 'Luyện Part 5 tuần 12',
    description: null,
    examId: 'e-1',
    examTitle: 'ETS 2026 Test 01',
    examCode: 'ETS-01',
    partCodes: ['PART_5'],
    parts: [
      {
        code: 'PART_5',
        name: 'Part 5 — Incomplete Sentences',
        skill: 'READING',
        questionStart: 101,
        questionEnd: 130,
        questionCount: 30,
      },
    ],
    durationSeconds: 1200,
    dueAt: '2027-01-02T22:00:00+07:00',
    status: 'PUBLISHED',
    publishedAt: '2026-12-30T08:00:00+07:00',
    createdAt: '2026-12-30T08:00:00+07:00',
    studentCount: 20,
    submittedCount: 10,
    hasAudio: false,
    audioReady: true,
    imageCount: 0,
    classes: [{ id: 'c-1', name: 'TOEIC 650+' }],
    wholeExam: false,
    fillBlank: false,
    inBank: true,
    ...patch,
  }
}

describe('getAssignmentCardBadge', () => {
  it('prioritizes CLOSED > missing audio > overdue > complete', () => {
    const closed = makeAssignment({ status: 'CLOSED', submittedCount: 20 })
    expect(getAssignmentCardBadge(closed, NOW)).toEqual({ label: 'Đã đóng', tone: 'paper' })

    const missingAudio = makeAssignment({
      parts: [{ code: 'PART_2', name: 'Part 2', skill: 'LISTENING', questionStart: 7, questionEnd: 31, questionCount: 25 }],
      hasAudio: false,
      audioReady: false,
      dueAt: '2026-12-30T10:00:00+07:00',
    })
    expect(getAssignmentCardBadge(missingAudio, NOW)).toEqual({ label: 'Thiếu file nghe', tone: 'warn' })

    const overdue = makeAssignment({ dueAt: '2026-12-29T13:00:00+07:00', submittedCount: 12 })
    expect(getAssignmentCardBadge(overdue, NOW)).toEqual({ label: 'Quá hạn', tone: 'danger' })

    const complete = makeAssignment({ submittedCount: 20 })
    expect(getAssignmentCardBadge(complete, NOW)).toEqual({ label: 'Đã nộp đủ', tone: 'olive' })

    expect(getAssignmentCardBadge(makeAssignment(), NOW)).toBeNull()
  })
})

describe('formatAssignmentDueLine', () => {
  it('formats today, overdue, and closed assignments clearly', () => {
    const today = makeAssignment({ dueAt: '2026-12-31T22:00:00+07:00' })
    expect(formatAssignmentDueLine(today, NOW)).toEqual({ text: 'Hạn 22:00 hôm nay', overdue: false })

    const overdue = makeAssignment({ dueAt: '2026-12-29T13:00:00+07:00', submittedCount: 5 })
    expect(formatAssignmentDueLine(overdue, NOW)).toEqual({ text: 'Quá hạn 2 ngày', overdue: true })

    const closed = makeAssignment({ status: 'CLOSED', dueAt: '2026-12-29T13:00:00+07:00' })
    expect(formatAssignmentDueLine(closed, NOW).overdue).toBe(false)
  })
})

describe('filterAndSortAssignments & buildAssignmentStatusTabs', () => {
  const items = [
    makeAssignment({ id: '1', title: 'Đề Full Test 01', wholeExam: true, submittedCount: 20, createdAt: '2026-12-31T10:00:00+07:00' }),
    makeAssignment({
      id: '2',
      title: 'Nghe Part 2',
      parts: [{ code: 'PART_2', name: 'Part 2', skill: 'LISTENING', questionStart: 7, questionEnd: 31, questionCount: 25 }],
      audioReady: false,
      classes: [{ id: 'c-2', name: 'TOEIC 450+' }],
      dueAt: '2026-12-31T21:00:00+07:00',
      submittedCount: 5,
      createdAt: '2026-12-30T10:00:00+07:00',
    }),
    makeAssignment({
      id: '3',
      title: 'Điền từ vựng',
      fillBlank: true,
      status: 'CLOSED',
      dueAt: '2026-12-29T20:00:00+07:00',
      submittedCount: 18,
      createdAt: '2026-12-28T10:00:00+07:00',
    }),
  ]

  it('computes accurate tab counts', () => {
    expect(buildAssignmentStatusTabs(items, NOW)).toEqual([
      { key: 'ALL', label: 'Tất cả', count: 3 },
      { key: 'PUBLISHED', label: 'Đang giao', count: 2 },
      { key: 'ATTENTION', label: 'Cần xử lý', count: 1 },
      { key: 'COMPLETE', label: 'Đã nộp đủ', count: 1 },
      { key: 'CLOSED', label: 'Đã đóng', count: 1 },
    ])
  })

  it('filters by class, type, skill, due, accent-insensitive query, and sorts', () => {
    const byQuery = filterAndSortAssignments(
      items,
      { tab: 'ALL', query: 'dien tu', classId: 'ALL', type: 'ALL', skill: 'ALL', due: 'ALL', sort: 'newest' },
      NOW,
    )
    expect(byQuery.map((x) => x.id)).toEqual(['3'])

    const byClassAndSkill = filterAndSortAssignments(
      items,
      { tab: 'ALL', query: '', classId: 'c-2', type: 'PART', skill: 'LISTENING', due: 'TODAY', sort: 'newest' },
      NOW,
    )
    expect(byClassAndSkill.map((x) => x.id)).toEqual(['2'])

    const byProgressAsc = filterAndSortAssignments(
      items,
      { tab: 'ALL', query: '', classId: 'ALL', type: 'ALL', skill: 'ALL', due: 'ALL', sort: 'progressAsc' },
      NOW,
    )
    expect(byProgressAsc.map((x) => x.id)).toEqual(['2', '3', '1'])

    const withGame = [
      ...items,
      makeAssignment({
        id: '4',
        kind: 'VOCAB_GAME',
        title: 'Game Mix Unit 1',
        examId: null,
        examTitle: '600 TOEIC · Unit 1',
        examCode: '',
        partCodes: [],
        parts: [],
        durationSeconds: 0,
        vocabGame: { vocabSetId: 'v-1', vocabSetTitle: '600 TOEIC', unitIndex: 1, gameKind: 'MIX', wordCount: 10 },
      }),
    ]
    const byGame = filterAndSortAssignments(
      withGame,
      { tab: 'ALL', query: '', classId: 'ALL', type: 'VOCAB_GAME', skill: 'ALL', due: 'ALL', sort: 'newest' },
      NOW,
    )
    expect(byGame.map((x) => x.id)).toEqual(['4'])
  })
})

describe('extendDueLocalInput', () => {
  it('extends from future due date or resets from now at 22:00 when past due', () => {
    const futureExtended = extendDueLocalInput('2027-01-02T21:00:00+07:00', 3, NOW)
    expect(futureExtended).toBe('2027-01-05T21:00')

    const pastExtended = extendDueLocalInput('2026-12-28T20:00:00+07:00', 1, NOW)
    expect(pastExtended).toBe('2027-01-01T22:00')
  })
})
