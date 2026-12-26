import { describe, expect, it } from 'vitest'
import { filterAndSortQuestions, filterAndSortStudents } from './report-analysis'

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
})
