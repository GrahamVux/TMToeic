import type { ExamReportItemDto, InactiveStudentDto } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import {
  filterAndSortExams,
  filterAndSortQuestions,
  filterAndSortStudents,
  filterSupportStudents,
  shortPartLabel,
} from './report-analysis'

const QUESTIONS = [
  { questionId: 'q1', partCode: 'PART_5', questionNumber: 101, answered: 10, blank: 0, correct: 9, accuracy: 90, avgSeconds: 12, topWrongOptionKey: 'B', topWrongCount: 1 },
  { questionId: 'q2', partCode: 'PART_5', questionNumber: 105, answered: 8, blank: 2, correct: 4, accuracy: 50, avgSeconds: 30, topWrongOptionKey: 'C', topWrongCount: 3 },
  { questionId: 'q3', partCode: 'PART_6', questionNumber: 131, answered: 10, blank: 0, correct: 7, accuracy: 70, avgSeconds: 20, topWrongOptionKey: 'A', topWrongCount: 2 },
  { questionId: 'q4', partCode: 'PART_7', questionNumber: 150, answered: 0, blank: 5, correct: 0, accuracy: null, avgSeconds: null, topWrongOptionKey: null, topWrongCount: 0 },
]

const STUDENTS = [
  { userId: 'u1', fullName: 'Nguyễn Minh Anh', studentCode: 'TM-1001', attempts: 2, bestScore: 850, latestScore: 850, answered: 20, correct: 18, accuracy: 90, avgSeconds: 15 },
  { userId: 'u2', fullName: 'Trần Quốc Bảo', studentCode: 'TM-1002', attempts: 5, bestScore: 620, latestScore: 600, answered: 20, correct: 10, accuracy: 50, avgSeconds: 24 },
  { userId: 'u3', fullName: 'Lê Thảo Nguyên', studentCode: 'TM-1003', attempts: 1, bestScore: null, latestScore: null, answered: 0, correct: 0, accuracy: null, avgSeconds: null },
]

describe('report-analysis helpers', () => {
  it('filters questions by number query, level, and partCode', () => {
    expect(filterAndSortQuestions(QUESTIONS, { query: 'Câu 105', level: 'all', sort: 'accuracy-asc' }).map((q) => q.questionNumber)).toEqual([105])
    expect(filterAndSortQuestions(QUESTIONS, { query: 'abc', level: 'all', sort: 'accuracy-asc' })).toEqual([])
    expect(filterAndSortQuestions(QUESTIONS, { query: '', level: 'weak', sort: 'accuracy-asc' }).map((q) => q.questionNumber)).toEqual([105])
    expect(filterAndSortQuestions(QUESTIONS, { query: '', level: 'hasBlank', sort: 'blank-desc' }).map((q) => q.questionNumber)).toEqual([150, 105])
    expect(filterAndSortQuestions(QUESTIONS, { query: '', level: 'all', partCode: 'PART_5', sort: 'number-desc' }).map((q) => q.questionNumber)).toEqual([105, 101])
  })

  it('keeps null accuracy and avgSeconds sorted last', () => {
    expect(filterAndSortQuestions(QUESTIONS, { query: '', level: 'all', sort: 'accuracy-asc' }).map((q) => q.questionNumber)).toEqual([105, 131, 101, 150])
    expect(filterAndSortQuestions(QUESTIONS, { query: '', level: 'all', sort: 'time-desc' }).map((q) => q.questionNumber)).toEqual([105, 131, 101, 150])
  })

  it('filters and sorts students with null scores/accuracy last', () => {
    expect(filterAndSortStudents(STUDENTS, { query: 'tm-1002', sort: 'accuracy-asc' }).map((s) => s.userId)).toEqual(['u2'])
    expect(filterAndSortStudents(STUDENTS, { query: '', sort: 'accuracy-asc' }).map((s) => s.userId)).toEqual(['u2', 'u1', 'u3'])
    expect(filterAndSortStudents(STUDENTS, { query: '', sort: 'score-desc' }).map((s) => s.userId)).toEqual(['u1', 'u2', 'u3'])
    expect(filterAndSortStudents(STUDENTS, { query: '', sort: 'attempts-desc' }).map((s) => s.userId)).toEqual(['u2', 'u1', 'u3'])
  })

  it('formats short part labels', () => {
    expect(shortPartLabel('PART_1')).toBe('P1')
    expect(shortPartLabel('PART_7')).toBe('P7')
  })

  it('filters and sorts exam report items with null-last metrics', () => {
    const exams: ExamReportItemDto[] = [
      {
        id: 'e1',
        code: 'ETS-01',
        title: 'ETS 2024 Test 1',
        status: 'PUBLISHED',
        totalQuestions: 200,
        students: 12,
        attempts: 15,
        answered: 3000,
        correct: 2400,
        accuracy: 80,
        averageScore: 760,
        lastSubmittedAt: '2026-12-28T10:00:00.000Z',
        weakestPart: null,
        parts: [],
      },
      {
        id: 'e2',
        code: 'YBM-02',
        title: 'YBM Vol 2 Test 2',
        status: 'ARCHIVED',
        totalQuestions: 200,
        students: 5,
        attempts: 5,
        answered: 1000,
        correct: 550,
        accuracy: 55,
        averageScore: 520,
        lastSubmittedAt: '2026-12-30T10:00:00.000Z',
        weakestPart: null,
        parts: [],
      },
      {
        id: 'e3',
        code: 'NEW-03',
        title: 'Bộ đề mới chưa làm',
        status: 'PUBLISHED',
        totalQuestions: 100,
        students: 0,
        attempts: 0,
        answered: 0,
        correct: 0,
        accuracy: null,
        averageScore: null,
        lastSubmittedAt: null,
        weakestPart: null,
        parts: [],
      },
    ]

    expect(filterAndSortExams(exams, { query: 'ybm', activity: 'all', sort: 'attempts-desc' }).map((e) => e.id)).toEqual(['e2'])
    expect(filterAndSortExams(exams, { query: '', activity: 'withAttempts', sort: 'attempts-desc' }).map((e) => e.id)).toEqual(['e1', 'e2'])
    expect(filterAndSortExams(exams, { query: '', activity: 'noAttempts', sort: 'attempts-desc' }).map((e) => e.id)).toEqual(['e3'])
    expect(filterAndSortExams(exams, { query: '', activity: 'archived', sort: 'attempts-desc' }).map((e) => e.id)).toEqual(['e2'])
    expect(filterAndSortExams(exams, { query: '', activity: 'all', sort: 'latest-desc' }).map((e) => e.id)).toEqual(['e2', 'e1', 'e3'])
    expect(filterAndSortExams(exams, { query: '', activity: 'all', sort: 'accuracy-asc' }).map((e) => e.id)).toEqual(['e2', 'e1', 'e3'])
    expect(filterAndSortExams(exams, { query: '', activity: 'all', sort: 'score-asc' }).map((e) => e.id)).toEqual(['e2', 'e1', 'e3'])
  })

  it('filters support students by reason and search query', () => {
    const items: InactiveStudentDto[] = [
      {
        id: 's1',
        fullName: 'Phạm Văn An',
        studentCode: 'TM-2001',
        lastActivityAt: null,
        daysInactive: null,
        accuracy: 42,
        overdueCount: 0,
        reasons: ['LOW_ACCURACY', 'INACTIVE'],
      },
      {
        id: 's2',
        fullName: 'Nguyễn Thị Bình',
        studentCode: 'TM-2002',
        lastActivityAt: '2026-12-29T00:00:00.000Z',
        daysInactive: 2,
        accuracy: 78,
        overdueCount: 2,
        reasons: ['OVERDUE'],
      },
    ]

    expect(filterSupportStudents(items, { query: '', reason: 'OVERDUE' }).map((s) => s.id)).toEqual(['s2'])
    expect(filterSupportStudents(items, { query: 'tm-2001', reason: 'ALL' }).map((s) => s.id)).toEqual(['s1'])
    expect(filterSupportStudents(items, { query: 'bình', reason: 'LOW_ACCURACY' })).toEqual([])
  })
})
