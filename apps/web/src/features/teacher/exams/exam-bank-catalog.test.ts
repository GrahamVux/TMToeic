import type { ExamSummaryDto } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import {
  buildExamShelves,
  EXAM_BANK_PAGE_SIZE,
  examNeedsAttention,
  examShelfBrand,
  filterBankExams,
  paginateBankExams,
} from './exam-bank-catalog'

function makeExam(overrides: Partial<ExamSummaryDto> & Pick<ExamSummaryDto, 'id' | 'code' | 'title' | 'parts'>): ExamSummaryDto {
  return {
    description: null,
    status: 'PUBLISHED',
    difficulty: 'MEDIUM',
    durationSeconds: 2700,
    totalQuestions: overrides.parts.reduce((sum, p) => sum + p.questionCount, 0),
    hasAudio: false,
    publishedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const ETS_FULL = makeExam({
  id: 'ets-full',
  code: 'ETS-2024-T1',
  title: 'ETS 2024 Test 1',
  hasAudio: true,
  parts: [
    { code: 'PART_1', name: 'Part 1 — Photographs', skill: 'LISTENING', questionStart: 1, questionEnd: 6, questionCount: 6 },
    { code: 'PART_5', name: 'Part 5 — Incomplete Sentences', skill: 'READING', questionStart: 101, questionEnd: 130, questionCount: 30 },
  ],
})

const YBM_LC_NO_AUDIO = makeExam({
  id: 'ybm-lc',
  code: 'YBM26-LC02',
  title: 'YBM Vol.3 Listening Test 2',
  hasAudio: false,
  parts: [
    { code: 'PART_1', name: 'Part 1 — Photographs', skill: 'LISTENING', questionStart: 1, questionEnd: 6, questionCount: 6 },
    { code: 'PART_2', name: 'Part 2 — Question-Response', skill: 'LISTENING', questionStart: 7, questionEnd: 31, questionCount: 25 },
  ],
})

const CUSTOM_RC = makeExam({
  id: 'gv-rc',
  code: 'GV-P5-REL01',
  title: 'Chuyên đề Part 5 — Mệnh đề quan hệ',
  parts: [{ code: 'PART_5', name: 'Part 5 — Incomplete Sentences', skill: 'READING', questionStart: 1, questionEnd: 30, questionCount: 30 }],
})

const DRAFT_LC = makeExam({
  id: 'draft-lc',
  code: 'GV-P2-WH03',
  title: 'Luyện phản xạ Part 2',
  status: 'PENDING_REVIEW',
  hasAudio: true,
  parts: [{ code: 'PART_2', name: 'Part 2 — Question-Response', skill: 'LISTENING', questionStart: 1, questionEnd: 25, questionCount: 25 }],
})

const FILL_EXAM = makeExam({
  id: 'fill-1',
  code: 'FILL-W12',
  title: 'Bài tập điền từ tuần 12',
  parts: [{ code: 'FILL_1', name: 'Điền từ', skill: 'READING', questionStart: 1, questionEnd: 10, questionCount: 10 }],
})

const ARCHIVED_LC = makeExam({
  id: 'arch-1',
  code: 'ETS22-T4',
  title: 'ETS 2022 Test 4',
  status: 'ARCHIVED',
  hasAudio: false,
  parts: [{ code: 'PART_1', name: 'Part 1 — Photographs', skill: 'LISTENING', questionStart: 1, questionEnd: 6, questionCount: 6 }],
})

describe('exam-bank-catalog', () => {
  it('classifies brand shelves and custom/fill exams accurately', () => {
    expect(examShelfBrand(ETS_FULL)).toEqual({ key: 'ets', label: 'Bộ ETS' })
    expect(examShelfBrand(YBM_LC_NO_AUDIO)).toEqual({ key: 'ybm', label: 'Bộ YBM' })
    expect(examShelfBrand(CUSTOM_RC)).toEqual({ key: 'custom', label: 'Đề tự soạn' })
    expect(examShelfBrand(FILL_EXAM)).toEqual({ key: 'fill', label: 'Bài điền từ' })
  })

  it('flags pending/draft exams and active listening exams without audio as needing attention', () => {
    expect(examNeedsAttention(ETS_FULL)).toBe(false)
    expect(examNeedsAttention(CUSTOM_RC)).toBe(false)
    expect(examNeedsAttention(YBM_LC_NO_AUDIO)).toBe(true)
    expect(examNeedsAttention(DRAFT_LC)).toBe(true)
    expect(examNeedsAttention(ARCHIVED_LC)).toBe(false)
  })

  it('builds shelf tabs with accurate counts and omits empty brand shelves', () => {
    const shelves = buildExamShelves([ETS_FULL, YBM_LC_NO_AUDIO, CUSTOM_RC, DRAFT_LC, ARCHIVED_LC])
    expect(shelves).toEqual([
      { key: 'ALL', label: 'Tất cả kho', count: 5 },
      { key: 'ets', label: 'Bộ ETS', count: 2 },
      { key: 'ybm', label: 'Bộ YBM', count: 1 },
      { key: 'custom', label: 'Đề tự soạn', count: 2 },
      { key: 'ATTENTION', label: 'Thiếu Audio / Chờ duyệt', count: 2 },
      { key: 'ARCHIVED', label: 'Đã lưu trữ', count: 1 },
    ])
  })

  it('filters by shelf, skill, and accent-insensitive search query', () => {
    const all = [ETS_FULL, YBM_LC_NO_AUDIO, CUSTOM_RC, DRAFT_LC, ARCHIVED_LC]
    expect(filterBankExams(all, { shelf: 'ATTENTION', skill: 'ALL', query: '' }).map((e) => e.id)).toEqual(['ybm-lc', 'draft-lc'])
    expect(filterBankExams(all, { shelf: 'ALL', skill: 'FULL', query: '' }).map((e) => e.id)).toEqual(['ets-full'])
    expect(filterBankExams(all, { shelf: 'ALL', skill: 'LISTENING', query: '' }).map((e) => e.id)).toEqual([
      'ybm-lc',
      'draft-lc',
      'arch-1',
    ])
    expect(filterBankExams(all, { shelf: 'ALL', skill: 'READING', query: 'menh de' }).map((e) => e.id)).toEqual(['gv-rc'])
  })

  it('paginates exams into 3x3 pages of 9 items, clamps out-of-range pages, and handles empty lists', () => {
    const twenty = Array.from({ length: 20 }, (_, i) =>
      makeExam({
        id: `ex-${i + 1}`,
        code: `EX-${i + 1}`,
        title: `Exam ${i + 1}`,
        parts: [{ code: 'PART_5', name: 'Part 5', skill: 'READING', questionStart: 1, questionEnd: 30, questionCount: 30 }],
      }),
    )

    expect(EXAM_BANK_PAGE_SIZE).toBe(9)

    const p1 = paginateBankExams(twenty, 1)
    expect(p1.page).toBe(1)
    expect(p1.totalPages).toBe(3)
    expect(p1.total).toBe(20)
    expect(p1.from).toBe(1)
    expect(p1.to).toBe(9)
    expect(p1.items.map((e) => e.id)).toEqual(['ex-1', 'ex-2', 'ex-3', 'ex-4', 'ex-5', 'ex-6', 'ex-7', 'ex-8', 'ex-9'])

    const p3 = paginateBankExams(twenty, 99)
    expect(p3.page).toBe(3)
    expect(p3.from).toBe(19)
    expect(p3.to).toBe(20)
    expect(p3.items.map((e) => e.id)).toEqual(['ex-19', 'ex-20'])

    const empty = paginateBankExams([], 2)
    expect(empty).toEqual({ items: [], page: 1, totalPages: 1, total: 0, from: 0, to: 0 })
  })
})
