import type { ExamPartQuestionStatDto, ExamPartStudentStatDto } from '@toeic/shared'

export type QuestionLevelFilter = 'all' | 'weak' | 'mid' | 'good' | 'hasBlank'
export type QuestionSortOption = 'accuracy-asc' | 'number-asc' | 'number-desc' | 'blank-desc' | 'time-desc'
export type StudentSortOption = 'accuracy-asc' | 'accuracy-desc' | 'name-asc' | 'attempts-desc' | 'score-desc'

function compareNullableAsc(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a - b
}

function compareNullableDesc(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  return b - a
}

function parseQuestionNumberQuery(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/^(?:câu|cau|#)\s*/i, '').trim()
  if (!cleaned) return ''
  if (!/^\d+$/.test(cleaned)) return null
  return cleaned
}

export function filterAndSortQuestions<T extends ExamPartQuestionStatDto & { partCode?: string }>(
  items: readonly T[],
  opts: { query: string; level: QuestionLevelFilter; partCode?: string; sort: QuestionSortOption },
): T[] {
  const parsedQuery = parseQuestionNumberQuery(opts.query)
  if (parsedQuery === null) return []

  const filtered = items.filter((q) => {
    if (opts.partCode && q.partCode !== opts.partCode) return false
    if (parsedQuery && !String(q.questionNumber).includes(parsedQuery)) return false
    if (opts.level === 'weak') return q.accuracy !== null && q.accuracy < 60
    if (opts.level === 'mid') return q.accuracy !== null && q.accuracy >= 60 && q.accuracy < 80
    if (opts.level === 'good') return q.accuracy !== null && q.accuracy >= 80
    if (opts.level === 'hasBlank') return q.blank > 0
    return true
  })

  return [...filtered].sort((a, b) => {
    switch (opts.sort) {
      case 'number-asc':
        return a.questionNumber - b.questionNumber
      case 'number-desc':
        return b.questionNumber - a.questionNumber
      case 'blank-desc':
        return b.blank - a.blank || compareNullableAsc(a.accuracy, b.accuracy) || a.questionNumber - b.questionNumber
      case 'time-desc':
        return compareNullableDesc(a.avgSeconds, b.avgSeconds) || a.questionNumber - b.questionNumber
      case 'accuracy-asc':
      default:
        return compareNullableAsc(a.accuracy, b.accuracy) || a.questionNumber - b.questionNumber
    }
  })
}

export function filterAndSortStudents<T extends ExamPartStudentStatDto & { bestScore?: number | null }>(
  items: readonly T[],
  opts: { query: string; sort: StudentSortOption },
): T[] {
  const needle = opts.query.trim().toLowerCase()
  const filtered = needle
    ? items.filter(
        (s) =>
          s.fullName.toLowerCase().includes(needle) ||
          (s.studentCode ? s.studentCode.toLowerCase().includes(needle) : false),
      )
    : items

  return [...filtered].sort((a, b) => {
    switch (opts.sort) {
      case 'accuracy-desc':
        return compareNullableDesc(a.accuracy, b.accuracy) || a.fullName.localeCompare(b.fullName, 'vi')
      case 'name-asc':
        return a.fullName.localeCompare(b.fullName, 'vi')
      case 'attempts-desc':
        return b.attempts - a.attempts || a.fullName.localeCompare(b.fullName, 'vi')
      case 'score-desc':
        return compareNullableDesc(a.bestScore ?? null, b.bestScore ?? null) || a.fullName.localeCompare(b.fullName, 'vi')
      case 'accuracy-asc':
      default:
        return compareNullableAsc(a.accuracy, b.accuracy) || a.fullName.localeCompare(b.fullName, 'vi')
    }
  })
}
