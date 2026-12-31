import type {
  ExamPartQuestionStatDto,
  ExamPartStudentStatDto,
  ExamReportItemDto,
  InactiveStudentDto,
  SupportReason,
} from '@toeic/shared'

export type QuestionLevelFilter = 'all' | 'weak' | 'mid' | 'good' | 'hasBlank'
export type QuestionSortOption = 'accuracy-asc' | 'number-asc' | 'number-desc' | 'blank-desc' | 'time-desc'
export type StudentSortOption = 'accuracy-asc' | 'accuracy-desc' | 'name-asc' | 'attempts-desc' | 'score-desc'
export type ExamActivityFilter = 'all' | 'withAttempts' | 'noAttempts' | 'archived'
export type ExamReportSortOption = 'attempts-desc' | 'latest-desc' | 'accuracy-asc' | 'score-asc' | 'title-asc'
export type SupportReasonFilter = 'ALL' | SupportReason

export function isWeakAccuracy(accuracy: number | null | undefined): boolean {
  return accuracy !== null && accuracy !== undefined && accuracy < 60
}

export function shortPartLabel(partCode: string): string {
  const match = /^PART_(\d+)$/i.exec(partCode)
  if (match) return `P${match[1]}`
  return partCode.replace(/^PART_/i, 'P').replace('_', ' ')
}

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

function timestampMs(iso: string | null): number | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  return Number.isNaN(ms) ? null : ms
}

export function filterAndSortExams<T extends ExamReportItemDto>(
  exams: readonly T[],
  opts: { query: string; activity: ExamActivityFilter; sort: ExamReportSortOption },
): T[] {
  const needle = opts.query.trim().toLowerCase()
  const filtered = exams.filter((exam) => {
    if (opts.activity === 'withAttempts' && exam.attempts <= 0) return false
    if (opts.activity === 'noAttempts' && exam.attempts > 0) return false
    if (opts.activity === 'archived' && exam.status !== 'ARCHIVED') return false
    if (needle) {
      const matchTitle = exam.title.toLowerCase().includes(needle)
      const matchCode = exam.code.toLowerCase().includes(needle)
      if (!matchTitle && !matchCode) return false
    }
    return true
  })

  return [...filtered].sort((a, b) => {
    switch (opts.sort) {
      case 'latest-desc':
        return (
          compareNullableDesc(timestampMs(a.lastSubmittedAt), timestampMs(b.lastSubmittedAt)) ||
          b.attempts - a.attempts ||
          a.title.localeCompare(b.title, 'vi')
        )
      case 'accuracy-asc':
        return compareNullableAsc(a.accuracy, b.accuracy) || b.attempts - a.attempts || a.title.localeCompare(b.title, 'vi')
      case 'score-asc':
        return (
          compareNullableAsc(a.averageScore, b.averageScore) ||
          b.attempts - a.attempts ||
          a.title.localeCompare(b.title, 'vi')
        )
      case 'title-asc':
        return a.title.localeCompare(b.title, 'vi')
      case 'attempts-desc':
      default:
        return b.attempts - a.attempts || a.title.localeCompare(b.title, 'vi')
    }
  })
}

export function filterSupportStudents<T extends InactiveStudentDto>(
  students: readonly T[],
  opts: { query: string; reason: SupportReasonFilter },
): T[] {
  const needle = opts.query.trim().toLowerCase()
  return students.filter((s) => {
    if (opts.reason !== 'ALL' && !s.reasons.includes(opts.reason)) return false
    if (needle) {
      const matchName = s.fullName.toLowerCase().includes(needle)
      const matchCode = s.studentCode ? s.studentCode.toLowerCase().includes(needle) : false
      if (!matchName && !matchCode) return false
    }
    return true
  })
}
