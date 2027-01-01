import { examKind, fold } from '@/features/practice/catalog'
import type { ExamSummaryDto, Skill } from '@toeic/shared'

export const MATRIX_PARTS: ReadonlyArray<{ code: string; short: string; skill: Skill }> = [
  { code: 'PART_1', short: 'P1', skill: 'LISTENING' },
  { code: 'PART_2', short: 'P2', skill: 'LISTENING' },
  { code: 'PART_3', short: 'P3', skill: 'LISTENING' },
  { code: 'PART_4', short: 'P4', skill: 'LISTENING' },
  { code: 'PART_5', short: 'P5', skill: 'READING' },
  { code: 'PART_6', short: 'P6', skill: 'READING' },
  { code: 'PART_7', short: 'P7', skill: 'READING' },
]

export type ExamShelfKey = 'ALL' | 'ATTENTION' | 'ARCHIVED' | 'ets' | 'ybm' | 'hacker' | 'economy' | 'custom' | 'fill'
export type ExamSkillFilter = 'ALL' | 'FULL' | 'LISTENING' | 'READING'

export type ExamShelfOption = {
  key: ExamShelfKey
  label: string
  count: number
}

const BRAND_SHELVES: ReadonlyArray<{ key: 'ets' | 'ybm' | 'hacker' | 'economy'; token: string; label: string }> = [
  { key: 'ets', token: 'ETS', label: 'Bộ ETS' },
  { key: 'ybm', token: 'YBM', label: 'Bộ YBM' },
  { key: 'hacker', token: 'HACKER', label: 'Bộ Hacker' },
  { key: 'economy', token: 'ECONOMY', label: 'Bộ Economy' },
]

/** Returns true when an exam is not yet published or is an active Listening exam without audio. */
export function examNeedsAttention(exam: Pick<ExamSummaryDto, 'status' | 'hasAudio' | 'parts'>): boolean {
  if (exam.status === 'DRAFT' || exam.status === 'PENDING_REVIEW' || exam.status === 'REJECTED' || exam.status === 'PROCESSING') {
    return true
  }
  if (exam.status !== 'ARCHIVED' && exam.parts.some((p) => p.skill === 'LISTENING') && !exam.hasAudio) {
    return true
  }
  return false
}

/** Classifies an exam into its series shelf (ETS, YBM, Hacker, Economy, Fill-blank, or Custom). */
export function examShelfBrand(exam: Pick<ExamSummaryDto, 'code' | 'title' | 'parts'>): { key: 'ets' | 'ybm' | 'hacker' | 'economy' | 'custom' | 'fill'; label: string } {
  if (exam.parts.length > 0 && exam.parts.every((p) => p.code === 'FILL_1')) {
    return { key: 'fill', label: 'Bài điền từ' }
  }
  const upper = `${exam.code} ${exam.title}`.toUpperCase()
  const matched = BRAND_SHELVES.find((b) => upper.includes(b.token))
  if (matched) return { key: matched.key, label: matched.label }
  return { key: 'custom', label: 'Đề tự soạn' }
}

/** Builds ordered shelf tabs with live counts for the exam bank. */
export function buildExamShelves(exams: readonly ExamSummaryDto[]): ExamShelfOption[] {
  const brandCounts = new Map<ExamShelfKey, number>()
  let attentionCount = 0
  let archivedCount = 0

  for (const exam of exams) {
    const brand = examShelfBrand(exam)
    brandCounts.set(brand.key, (brandCounts.get(brand.key) ?? 0) + 1)
    if (examNeedsAttention(exam)) attentionCount += 1
    if (exam.status === 'ARCHIVED') archivedCount += 1
  }

  const shelves: ExamShelfOption[] = [{ key: 'ALL', label: 'Tất cả kho', count: exams.length }]

  const brandOrder: ReadonlyArray<{ key: 'ets' | 'ybm' | 'hacker' | 'economy' | 'custom' | 'fill'; label: string }> = [
    ...BRAND_SHELVES.map(({ key, label }) => ({ key, label })),
    { key: 'custom', label: 'Đề tự soạn' },
    { key: 'fill', label: 'Bài điền từ' },
  ]

  for (const brand of brandOrder) {
    const count = brandCounts.get(brand.key) ?? 0
    if (count > 0) shelves.push({ key: brand.key, label: brand.label, count })
  }

  shelves.push({ key: 'ATTENTION', label: 'Thiếu Audio / Chờ duyệt', count: attentionCount })
  if (archivedCount > 0) {
    shelves.push({ key: 'ARCHIVED', label: 'Đã lưu trữ', count: archivedCount })
  }

  return shelves
}

export const EXAM_BANK_PAGE_SIZE = 9

export function paginateBankExams<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize = EXAM_BANK_PAGE_SIZE,
): { items: T[]; page: number; totalPages: number; total: number; from: number; to: number } {
  const total = items.length
  const safeSize = Math.max(1, Math.trunc(pageSize))
  const totalPages = Math.max(1, Math.ceil(total / safeSize))
  const rawPage = Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 1
  const page = Math.min(totalPages, Math.max(1, rawPage))
  if (total === 0) {
    return { items: [], page: 1, totalPages: 1, total: 0, from: 0, to: 0 }
  }
  const start = (page - 1) * safeSize
  return {
    items: items.slice(start, start + safeSize),
    page,
    totalPages,
    total,
    from: start + 1,
    to: Math.min(total, start + safeSize),
  }
}

/** Filters exams by shelf tab, skill category, and accent-folded search query. */
export function filterBankExams(
  exams: readonly ExamSummaryDto[],
  filter: { shelf: ExamShelfKey; skill: ExamSkillFilter; query: string },
): ExamSummaryDto[] {
  const needle = fold(filter.query.trim())

  return exams.filter((exam) => {
    if (filter.shelf === 'ATTENTION') {
      if (!examNeedsAttention(exam)) return false
    } else if (filter.shelf === 'ARCHIVED') {
      if (exam.status !== 'ARCHIVED') return false
    } else if (filter.shelf !== 'ALL') {
      if (examShelfBrand(exam).key !== filter.shelf) return false
    }

    if (filter.skill !== 'ALL') {
      const kind = examKind(exam.parts)
      if (filter.skill === 'FULL' && kind !== 'full') return false
      if (filter.skill === 'LISTENING' && kind !== 'listening') return false
      if (filter.skill === 'READING' && kind !== 'reading') return false
    }

    if (!needle) return true

    const brandLabel = examShelfBrand(exam).label
    if (
      fold(exam.code).includes(needle) ||
      fold(exam.title).includes(needle) ||
      (exam.description ? fold(exam.description).includes(needle) : false) ||
      fold(brandLabel).includes(needle)
    ) {
      return true
    }

    return exam.parts.some((p) => fold(p.code).includes(needle) || fold(p.name).includes(needle))
  })
}
