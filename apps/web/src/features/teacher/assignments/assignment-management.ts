import { partName } from '@/features/exams/exams.queries'
import { fold } from '@/features/practice/catalog'
import type { AssignmentDto } from '@toeic/shared'

export const ASSIGNMENT_PAGE_SIZE = 16

export type AssignmentStatusTab = 'ALL' | 'PUBLISHED' | 'ATTENTION' | 'COMPLETE' | 'CLOSED'
export type AssignmentTypeFilter = 'ALL' | 'WHOLE' | 'PART' | 'FILL' | 'VOCAB_GAME'
export type AssignmentSkillScopeFilter = 'ALL' | 'LISTENING' | 'READING'
export type AssignmentDueFilter = 'ALL' | 'TODAY' | 'NEXT_7' | 'OVERDUE'
export type AssignmentSortOption = 'newest' | 'dueAsc' | 'progressAsc'

export type AssignmentManagementFilters = {
  tab: AssignmentStatusTab
  query: string
  classId: string
  type: AssignmentTypeFilter
  skill: AssignmentSkillScopeFilter
  due: AssignmentDueFilter
  sort: AssignmentSortOption
}

export function hasListeningPart(a: AssignmentDto): boolean {
  return a.parts.some((p) => p.skill === 'LISTENING')
}

export function hasReadingPart(a: AssignmentDto): boolean {
  return a.parts.some((p) => p.skill === 'READING')
}

export function isAssignmentMissingAudio(a: AssignmentDto): boolean {
  return hasListeningPart(a) && !(a.audioReady ?? a.hasAudio)
}

export function isAssignmentOverdue(a: AssignmentDto, nowMs = Date.now()): boolean {
  if (a.status === 'CLOSED' || !a.dueAt) return false
  return new Date(a.dueAt).getTime() < nowMs
}

export function isAssignmentFullySubmitted(a: AssignmentDto): boolean {
  return a.studentCount > 0 && a.submittedCount >= a.studentCount
}

export function assignmentNeedsAttention(a: AssignmentDto, nowMs = Date.now()): boolean {
  if (a.status === 'CLOSED') return false
  return isAssignmentMissingAudio(a) || (isAssignmentOverdue(a, nowMs) && !isAssignmentFullySubmitted(a))
}

export function getAssignmentCardBadge(
  a: AssignmentDto,
  nowMs = Date.now(),
): { label: string; tone: 'paper' | 'warn' | 'danger' | 'olive' } | null {
  if (a.status === 'CLOSED') return { label: 'Đã đóng', tone: 'paper' }
  if (isAssignmentMissingAudio(a)) return { label: 'Thiếu file nghe', tone: 'warn' }
  if (isAssignmentOverdue(a, nowMs) && !isAssignmentFullySubmitted(a)) return { label: 'Quá hạn', tone: 'danger' }
  if (isAssignmentFullySubmitted(a)) return { label: 'Đã nộp đủ', tone: 'olive' }
  return null
}

export function formatAssignmentDueLine(a: AssignmentDto, nowMs = Date.now()): { text: string; overdue: boolean } {
  if (!a.dueAt) return { text: 'Không giới hạn hạn nộp', overdue: false }
  const dueDate = new Date(a.dueAt)
  const nowDate = new Date(nowMs)
  const timeStr = dueDate.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  const dayStr = dueDate.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })
  if (a.status === 'CLOSED') return { text: `Hạn ${dayStr}, ${timeStr}`, overdue: false }

  const diffMs = dueDate.getTime() - nowMs
  if (diffMs < 0 && !isAssignmentFullySubmitted(a)) {
    const days = Math.max(1, Math.round(Math.abs(diffMs) / 86_400_000))
    return { text: `Quá hạn ${days} ngày`, overdue: true }
  }
  if (dueDate.toDateString() === nowDate.toDateString()) {
    return { text: `Hạn ${timeStr} hôm nay`, overdue: false }
  }
  return { text: `Hạn ${dayStr}, ${timeStr}`, overdue: false }
}

export function formatAssignmentClassLabel(a: AssignmentDto): string {
  const classes = a.classes ?? []
  if (classes.length === 1) return classes[0]!.name
  if (classes.length > 1) return `${classes[0]!.name} +${classes.length - 1}`
  return `${a.studentCount} học viên`
}

export function formatAssignmentScopeText(a: AssignmentDto): string {
  if (a.kind === 'VOCAB_GAME' && a.vocabGame) return `Game ${a.vocabGame.gameKind}`
  if (a.wholeExam) return 'Cả bộ đề'
  if (a.fillBlank) return 'Điền từ'
  return a.parts.map((p) => partName(p.code).split(' — ')[0]).join(', ')
}

export function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function extendDueLocalInput(currentDueIso: string | null, days: number, nowMs = Date.now()): string {
  let base: Date
  if (currentDueIso) {
    const parsed = new Date(currentDueIso)
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() >= nowMs) {
      base = parsed
    } else {
      base = new Date(nowMs)
      base.setHours(22, 0, 0, 0)
    }
  } else {
    base = new Date(nowMs)
    base.setHours(22, 0, 0, 0)
  }
  base.setDate(base.getDate() + days)
  return toLocalDateTimeInput(base)
}

export function buildAssignmentStatusTabs(
  list: AssignmentDto[],
  nowMs = Date.now(),
): ReadonlyArray<{ key: AssignmentStatusTab; label: string; count: number }> {
  return [
    { key: 'ALL', label: 'Tất cả', count: list.length },
    { key: 'PUBLISHED', label: 'Đang giao', count: list.filter((a) => a.status === 'PUBLISHED').length },
    { key: 'ATTENTION', label: 'Cần xử lý', count: list.filter((a) => assignmentNeedsAttention(a, nowMs)).length },
    { key: 'COMPLETE', label: 'Đã nộp đủ', count: list.filter(isAssignmentFullySubmitted).length },
    { key: 'CLOSED', label: 'Đã đóng', count: list.filter((a) => a.status === 'CLOSED').length },
  ]
}

export function filterAndSortAssignments(
  list: AssignmentDto[],
  filters: AssignmentManagementFilters,
  nowMs = Date.now(),
): AssignmentDto[] {
  const needle = fold(filters.query.trim())
  const nowDateStr = new Date(nowMs).toDateString()

  const filtered = list.filter((a) => {
    if (filters.tab === 'PUBLISHED' && a.status !== 'PUBLISHED') return false
    if (filters.tab === 'ATTENTION' && !assignmentNeedsAttention(a, nowMs)) return false
    if (filters.tab === 'COMPLETE' && !isAssignmentFullySubmitted(a)) return false
    if (filters.tab === 'CLOSED' && a.status !== 'CLOSED') return false

    if (filters.classId !== 'ALL') {
      const hasClass = (a.classes ?? []).some((c) => c.id === filters.classId)
      if (!hasClass) return false
    }

    if (filters.type === 'WHOLE' && (a.kind === 'VOCAB_GAME' || !a.wholeExam)) return false
    if (filters.type === 'FILL' && (a.kind === 'VOCAB_GAME' || !a.fillBlank)) return false
    if (filters.type === 'VOCAB_GAME' && a.kind !== 'VOCAB_GAME') return false
    if (filters.type === 'PART' && (a.kind === 'VOCAB_GAME' || a.wholeExam || a.fillBlank)) return false

    if (filters.skill === 'LISTENING' && !hasListeningPart(a)) return false
    if (filters.skill === 'READING' && !hasReadingPart(a)) return false

    if (filters.due !== 'ALL') {
      if (!a.dueAt) return false
      const dueDate = new Date(a.dueAt)
      const dueMs = dueDate.getTime()
      if (filters.due === 'TODAY' && dueDate.toDateString() !== nowDateStr) return false
      if (filters.due === 'NEXT_7' && (dueMs < nowMs || dueMs > nowMs + 7 * 86_400_000)) return false
      if (filters.due === 'OVERDUE' && !isAssignmentOverdue(a, nowMs)) return false
    }

    if (needle) {
      const classNames = (a.classes ?? []).map((c) => c.name).join(' ')
      const haystack = fold(`${a.title} ${a.examTitle} ${a.examCode} ${a.partCodes.join(' ')} ${classNames}`)
      if (!haystack.includes(needle)) return false
    }

    return true
  })

  return [...filtered].sort((a, b) => {
    if (filters.sort === 'dueAsc') {
      const da = a.dueAt ? new Date(a.dueAt).getTime() : Number.POSITIVE_INFINITY
      const db = b.dueAt ? new Date(b.dueAt).getTime() : Number.POSITIVE_INFINITY
      return da - db
    }
    if (filters.sort === 'progressAsc') {
      const ra = a.submittedCount / Math.max(1, a.studentCount)
      const rb = b.submittedCount / Math.max(1, b.studentCount)
      return ra - rb
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })
}
