import type { ExamSummaryDto } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import {
  filterAssignableExams,
  getPartFilterOptions,
  getSkillFilterOptions,
  reconcilePartFilter,
} from './assignment-exam-filter'

function makeExam(
  overrides: Partial<ExamSummaryDto> & Pick<ExamSummaryDto, 'id' | 'code' | 'title' | 'parts'>,
): ExamSummaryDto {
  return {
    description: null,
    status: 'PUBLISHED',
    difficulty: 'MEDIUM',
    durationSeconds: 3600,
    totalQuestions: overrides.parts.reduce((sum, p) => sum + p.questionCount, 0),
    hasAudio: false,
    publishedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const LC_EXAM = makeExam({
  id: 'lc-1',
  code: 'YBM-2026-LC-TEST-01',
  title: 'YBM 2026 Listening Test 1',
  hasAudio: true,
  parts: [
    { code: 'PART_1', name: 'Part 1 — Photographs', skill: 'LISTENING', questionStart: 1, questionEnd: 6, questionCount: 6 },
    { code: 'PART_2', name: 'Part 2 — Question-Response', skill: 'LISTENING', questionStart: 7, questionEnd: 31, questionCount: 25 },
    { code: 'PART_3', name: 'Part 3 — Conversations', skill: 'LISTENING', questionStart: 32, questionEnd: 70, questionCount: 39 },
    { code: 'PART_4', name: 'Part 4 — Talks', skill: 'LISTENING', questionStart: 71, questionEnd: 100, questionCount: 30 },
  ],
})

const RC_EXAM = makeExam({
  id: 'rc-1',
  code: 'DEMO-READING-01',
  title: 'Demo Mini Test — Reading (Part 5–7)',
  parts: [
    { code: 'PART_5', name: 'Part 5 — Incomplete Sentences', skill: 'READING', questionStart: 1, questionEnd: 10, questionCount: 10 },
    { code: 'PART_6', name: 'Part 6 — Text Completion', skill: 'READING', questionStart: 11, questionEnd: 14, questionCount: 4 },
    { code: 'PART_7', name: 'Part 7 — Reading Comprehension', skill: 'READING', questionStart: 15, questionEnd: 19, questionCount: 5 },
  ],
})

const FULL_EXAM = makeExam({
  id: 'full-1',
  code: 'ETS-2024-FULL-01',
  title: 'Đề thi thử ETS 2024 — Bộ đầy đủ',
  hasAudio: true,
  parts: [
    { code: 'PART_1', name: 'Part 1 — Photographs', skill: 'LISTENING', questionStart: 1, questionEnd: 6, questionCount: 6 },
    { code: 'PART_5', name: 'Part 5 — Incomplete Sentences', skill: 'READING', questionStart: 101, questionEnd: 130, questionCount: 30 },
  ],
})

const FILL_EXAM = makeExam({
  id: 'fill-1',
  code: 'FILL-WEEK-12',
  title: 'Bài tập điền từ tuần 12',
  parts: [
    { code: 'FILL_1', name: 'Điền từ', skill: 'READING', questionStart: 1, questionEnd: 10, questionCount: 10 },
  ],
})

describe('assignment-exam-filter', () => {
  describe('getSkillFilterOptions', () => {
    it('returns enabled skills in display order', () => {
      expect(getSkillFilterOptions()).toEqual([
        { code: 'LISTENING', name: 'Listening' },
        { code: 'READING', name: 'Reading' },
      ])
    })
  })

  describe('getPartFilterOptions', () => {
    it('returns PART_1..PART_7 when skill is ALL and no FILL_1 exists', () => {
      const options = getPartFilterOptions([LC_EXAM, RC_EXAM], 'ALL')
      expect(options.map((p) => p.code)).toEqual([
        'PART_1',
        'PART_2',
        'PART_3',
        'PART_4',
        'PART_5',
        'PART_6',
        'PART_7',
      ])
    })

    it('narrows options to Listening or Reading parts based on selected skill', () => {
      expect(getPartFilterOptions([LC_EXAM, RC_EXAM], 'LISTENING').map((p) => p.code)).toEqual([
        'PART_1',
        'PART_2',
        'PART_3',
        'PART_4',
      ])
      expect(getPartFilterOptions([LC_EXAM, RC_EXAM], 'READING').map((p) => p.code)).toEqual([
        'PART_5',
        'PART_6',
        'PART_7',
      ])
    })

    it('includes FILL_1 only when at least one published exam contains FILL_1', () => {
      const allWithFill = getPartFilterOptions([LC_EXAM, FILL_EXAM], 'ALL')
      expect(allWithFill.some((p) => p.code === 'FILL_1' && p.name === 'Điền từ')).toBe(true)

      const readingWithFill = getPartFilterOptions([LC_EXAM, FILL_EXAM], 'READING')
      expect(readingWithFill.some((p) => p.code === 'FILL_1')).toBe(true)

      const listeningWithFill = getPartFilterOptions([LC_EXAM, FILL_EXAM], 'LISTENING')
      expect(listeningWithFill.some((p) => p.code === 'FILL_1')).toBe(false)
    })
  })

  describe('reconcilePartFilter', () => {
    it('keeps current part when it belongs to the next skill, otherwise resets to ALL', () => {
      expect(reconcilePartFilter([LC_EXAM, RC_EXAM], 'LISTENING', 'PART_2')).toBe('PART_2')
      expect(reconcilePartFilter([LC_EXAM, RC_EXAM], 'LISTENING', 'PART_5')).toBe('ALL')
      expect(reconcilePartFilter([LC_EXAM, RC_EXAM], 'ALL', 'PART_5')).toBe('PART_5')
      expect(reconcilePartFilter([LC_EXAM, RC_EXAM], 'READING', 'FILL_1')).toBe('ALL')
      expect(reconcilePartFilter([LC_EXAM, FILL_EXAM], 'READING', 'FILL_1')).toBe('FILL_1')
    })
  })

  describe('filterAssignableExams', () => {
    const exams = [LC_EXAM, RC_EXAM, FULL_EXAM, FILL_EXAM]

    it('returns all exams when filters are default', () => {
      expect(filterAssignableExams(exams, { query: '', skill: 'ALL', partCode: 'ALL' })).toEqual(exams)
    })

    it('filters by skill including full-test bundles containing that skill', () => {
      expect(filterAssignableExams(exams, { query: '', skill: 'LISTENING', partCode: 'ALL' }).map((e) => e.id)).toEqual([
        'lc-1',
        'full-1',
      ])
      expect(filterAssignableExams(exams, { query: '', skill: 'READING', partCode: 'ALL' }).map((e) => e.id)).toEqual([
        'rc-1',
        'full-1',
        'fill-1',
      ])
    })

    it('filters by specific part code', () => {
      expect(filterAssignableExams(exams, { query: '', skill: 'ALL', partCode: 'PART_5' }).map((e) => e.id)).toEqual([
        'rc-1',
        'full-1',
      ])
      expect(filterAssignableExams(exams, { query: '', skill: 'ALL', partCode: 'PART_3' }).map((e) => e.id)).toEqual([
        'lc-1',
      ])
    })

    it('matches title, code, or part name without accent or case sensitivity', () => {
      expect(filterAssignableExams(exams, { query: 'de thi', skill: 'ALL', partCode: 'ALL' }).map((e) => e.id)).toEqual([
        'full-1',
      ])
      expect(filterAssignableExams(exams, { query: 'ybm-2026', skill: 'ALL', partCode: 'ALL' }).map((e) => e.id)).toEqual([
        'lc-1',
      ])
      expect(filterAssignableExams(exams, { query: 'part 6', skill: 'ALL', partCode: 'ALL' }).map((e) => e.id)).toEqual([
        'rc-1',
      ])
    })

    it('combines query, skill, and partCode with AND semantics', () => {
      expect(
        filterAssignableExams(exams, { query: 'ets', skill: 'READING', partCode: 'PART_5' }).map((e) => e.id),
      ).toEqual(['full-1'])
      expect(
        filterAssignableExams(exams, { query: 'ets', skill: 'READING', partCode: 'PART_7' }).map((e) => e.id),
      ).toEqual([])
    })
  })
})
