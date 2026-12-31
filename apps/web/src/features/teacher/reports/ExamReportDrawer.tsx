import { buttonClasses } from '@/components/ui/Button'
import { InlineLoading } from '@/components/ui/LoadingScreen'
import { Input } from '@/components/ui/Primitives'
import { SelectMenu } from '@/components/ui/SelectMenu'
import { partName } from '@/features/exams/exams.queries'
import { useExamAnalysis, useExamPartDetail } from '@/features/progress/progress.queries'
import { cn } from '@/lib/cn'
import type { ExamReportItemDto } from '@toeic/shared'
import { Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import {
  filterAndSortQuestions,
  filterAndSortStudents,
  isWeakAccuracy,
  shortPartLabel,
  type QuestionLevelFilter,
  type QuestionSortOption,
  type StudentSortOption,
} from './report-analysis'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function accuracyClass(accuracy: number | null | undefined): string {
  if (accuracy === null || accuracy === undefined) return 'text-ink-soft'
  return accuracy < 60 ? 'font-semibold text-danger' : 'font-semibold text-ink'
}

export function ExamReportDrawer({
  exam,
  initialScope = 'ALL',
  onClose,
}: {
  exam: ExamReportItemDto
  initialScope?: 'ALL' | string
  onClose: () => void
}) {
  const [scope, setScope] = useState<'ALL' | string>(initialScope)
  const [tab, setTab] = useState<'questions' | 'students'>('questions')
  const [qQuery, setQQuery] = useState('')
  const [qPart, setQPart] = useState('')
  const [qLevel, setQLevel] = useState<QuestionLevelFilter>('all')
  const [qSort, setQSort] = useState<QuestionSortOption>('accuracy-asc')
  const [sQuery, setSQuery] = useState('')
  const [sSort, setSSort] = useState<StudentSortOption>('accuracy-asc')

  const drawerRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const [previousFocus] = useState<HTMLElement | null>(() =>
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  )

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const dialog = drawerRef.current
    if (dialog && !dialog.contains(document.activeElement)) {
      const first = dialog.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
      ;(first ?? dialog).focus()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (dialog?.querySelector('[aria-expanded="true"]')) return
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab' || !dialog) return
      const focusables = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter((el) => el.offsetParent !== null)
      if (focusables.length === 0) {
        e.preventDefault()
        dialog.focus()
        return
      }
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey)
      previousFocus?.focus?.()
    }
  }, [previousFocus])

  const isWhole = scope === 'ALL'
  const analysis = useExamAnalysis(exam.id, isWhole)
  const partDetail = useExamPartDetail(exam.id, scope, !isWhole)

  const selectedPart = exam.parts.find((p) => p.partCode === scope) ?? null

  const activeQuestions = useMemo(() => {
    if (isWhole) return analysis.data?.questions ?? []
    return partDetail.data?.questions ?? []
  }, [isWhole, analysis.data?.questions, partDetail.data?.questions])

  const activeStudents = useMemo(() => {
    if (isWhole) return analysis.data?.students ?? []
    return partDetail.data?.students ?? []
  }, [isWhole, analysis.data?.students, partDetail.data?.students])

  const filteredQuestions = useMemo(
    () =>
      filterAndSortQuestions(activeQuestions, {
        query: qQuery,
        level: qLevel,
        partCode: isWhole && qPart ? qPart : undefined,
        sort: qSort,
      }),
    [activeQuestions, qQuery, qLevel, isWhole, qPart, qSort],
  )

  const effectiveStudentSort: StudentSortOption = !isWhole && sSort === 'score-desc' ? 'accuracy-asc' : sSort
  const filteredStudents = useMemo(
    () => filterAndSortStudents(activeStudents, { query: sQuery, sort: effectiveStudentSort }),
    [activeStudents, sQuery, effectiveStudentSort],
  )

  const activeLoading = isWhole ? analysis.isPending : partDetail.isPending
  const activeError = isWhole ? analysis.isError : partDetail.isError

  const totalScored = analysis.data ? analysis.data.scoreDistribution.reduce((sum, b) => sum + b.count, 0) : 0
  const maxBucket = analysis.data ? Math.max(1, ...analysis.data.scoreDistribution.map((b) => b.count)) : 1

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={drawerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Phân tích ${exam.title}`}
        className="ui-dialog flex h-full w-full max-w-3xl flex-col border-l border-gold/35 bg-cream text-ink shadow-[0_24px_64px_rgba(15,23,42,0.24)] focus:outline-none"
      >
        <div className="shrink-0 border-b border-gold/25 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="serif text-xl font-bold leading-snug">{exam.title}</h2>
              <p className="mt-1 text-xs text-ink-soft tabular-nums">
                {exam.code} · {exam.totalQuestions} câu · {exam.attempts} lượt nộp · {exam.students} học viên
                {exam.status === 'ARCHIVED' ? ' · Đã lưu trữ' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="-mt-1 -mr-1 flex size-9 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
            >
              <X className="size-4" />
            </button>
          </div>

          {exam.parts.length > 0 ? (
            <div className="ux-scroll mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Phạm vi phân tích">
              <button
                type="button"
                role="tab"
                aria-selected={isWhole}
                onClick={() => setScope('ALL')}
                className={cn(
                  'inline-flex shrink-0 items-center rounded-lg px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  isWhole ? 'bg-button text-button-ink' : 'bg-paper text-ink-soft hover:bg-paper-2 hover:text-ink',
                )}
              >
                Toàn đề
              </button>
              {exam.parts.map((part) => {
                const active = scope === part.partCode
                const weak = isWeakAccuracy(part.accuracy)
                return (
                  <button
                    key={part.partCode}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScope(part.partCode)}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                      active ? 'bg-button text-button-ink' : 'bg-paper text-ink-soft hover:bg-paper-2 hover:text-ink',
                    )}
                  >
                    {weak && !active ? <span className="size-1.5 rounded-full bg-danger" aria-hidden="true" /> : null}
                    <span>{part.partCode.replace('PART_', 'Part ')}</span>
                    <span className={active ? 'opacity-90' : weak ? 'text-danger' : 'opacity-75'}>
                      {part.accuracy !== null ? `${part.accuracy}%` : '—'}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>

        <div className="ux-scroll min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {activeLoading ? (
            <div className="rounded-xl border border-gold/25 bg-paper px-4 py-4">
              <InlineLoading size="xs" message={isWhole ? 'Đang tải phân tích toàn đề…' : 'Đang tải chi tiết phần thi…'} />
            </div>
          ) : activeError ? (
            <div className="rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-xs text-danger" role="alert">
              {isWhole ? 'Không tải được phân tích toàn đề.' : 'Không tải được chi tiết phần thi.'}
            </div>
          ) : (
            <>
              {isWhole && analysis.data ? (
                <>
                  <div className="grid grid-cols-2 divide-y divide-gold/25 rounded-xl border border-gold/30 bg-paper sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                    <div className="px-3.5 py-2.5">
                      <p className="text-[12px] text-ink-soft">Điểm trung bình</p>
                      <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">{analysis.data.averageScore ?? '—'}</p>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <p className="text-[12px] text-ink-soft">Cao / Thấp nhất</p>
                      <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">
                        {analysis.data.highestScore !== null || analysis.data.lowestScore !== null
                          ? `${analysis.data.highestScore ?? '—'} / ${analysis.data.lowestScore ?? '—'}`
                          : '—'}
                      </p>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <p className="text-[12px] text-ink-soft">Tỷ lệ đúng</p>
                      <p className={cn('mt-0.5 text-lg font-bold tabular-nums', isWeakAccuracy(exam.accuracy) ? 'text-danger' : 'text-ink')}>
                        {exam.accuracy !== null ? `${exam.accuracy}%` : '—'}
                      </p>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <p className="text-[12px] text-ink-soft">Lượt có điểm</p>
                      <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">{totalScored}</p>
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-gold/30 bg-paper p-3.5">
                      <p className="text-xs font-semibold text-ink">Phổ điểm</p>
                      {totalScored === 0 ? (
                        <p className="mt-2.5 text-xs text-ink-soft">Chưa có lượt thi nào có điểm quy đổi.</p>
                      ) : (
                        <div className="mt-2.5 space-y-2">
                          {analysis.data.scoreDistribution.map((bucket) => {
                            const width = Math.round((bucket.count / maxBucket) * 100)
                            return (
                              <div key={bucket.label} className="grid grid-cols-[60px_1fr_28px] items-center gap-2 text-xs tabular-nums">
                                <span className="text-ink-soft">{bucket.label}</span>
                                <div className="h-1.5 overflow-hidden rounded-full bg-ink/8 dark:bg-white/10">
                                  <div className="h-full rounded-full bg-button/75 transition-[width] duration-300" style={{ width: `${width}%` }} />
                                </div>
                                <span className="text-right font-semibold text-ink">{bucket.count}</span>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-gold/30 bg-paper p-3.5">
                      <p className="text-xs font-semibold text-ink">Tỷ lệ đúng từng Part</p>
                      {exam.parts.length === 0 ? (
                        <p className="mt-2.5 text-xs text-ink-soft">Chưa có dữ liệu theo Part.</p>
                      ) : (
                        <div className="mt-2 space-y-1">
                          {exam.parts.map((part) => {
                            const weak = isWeakAccuracy(part.accuracy)
                            return (
                              <button
                                key={part.partCode}
                                type="button"
                                onClick={() => setScope(part.partCode)}
                                className="flex w-full items-center justify-between gap-2.5 rounded-lg px-2 py-1 text-left text-xs transition hover:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                              >
                                <span className="w-16 shrink-0 font-semibold text-ink">{part.partCode.replace('PART_', 'Part ')}</span>
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/8 dark:bg-white/10">
                                  <div
                                    className={cn('h-full rounded-full transition-[width] duration-300', weak ? 'bg-danger-fill/75' : 'bg-button/70')}
                                    style={{ width: `${part.accuracy ?? 0}%` }}
                                  />
                                </div>
                                <span className={cn('w-10 text-right tabular-nums', weak ? 'font-semibold text-danger' : 'font-medium text-ink')}>
                                  {part.accuracy !== null ? `${part.accuracy}%` : '—'}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : null}

              {!isWhole && partDetail.data ? (
                <div className="grid grid-cols-3 divide-x divide-gold/25 rounded-xl border border-gold/30 bg-paper">
                  <div className="px-3.5 py-2.5">
                    <p className="text-[12px] text-ink-soft">Tỷ lệ đúng {shortPartLabel(scope)}</p>
                    <p className={cn('mt-0.5 text-lg font-bold tabular-nums', isWeakAccuracy(selectedPart?.accuracy) ? 'text-danger' : 'text-ink')}>
                      {selectedPart?.accuracy !== null && selectedPart?.accuracy !== undefined ? `${selectedPart.accuracy}%` : '—'}
                    </p>
                  </div>
                  <div className="px-3.5 py-2.5">
                    <p className="text-[12px] text-ink-soft">TG TB / câu</p>
                    <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">
                      {partDetail.data.avgSeconds !== null ? `${partDetail.data.avgSeconds}s` : '—'}
                    </p>
                  </div>
                  <div className="px-3.5 py-2.5">
                    <p className="text-[12px] text-ink-soft">Tỷ lệ bỏ trống</p>
                    <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">
                      {partDetail.data.blankRate !== null ? `${partDetail.data.blankRate}%` : '—'}
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-gold/30 bg-paper p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setTab('questions')}
                      className={cn(
                        'rounded-md px-3 py-1 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                        tab === 'questions' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
                      )}
                    >
                      Câu hỏi ({activeQuestions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('students')}
                      className={cn(
                        'rounded-md px-3 py-1 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                        tab === 'students' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
                      )}
                    >
                      Học viên ({activeStudents.length})
                    </button>
                  </div>
                </div>

                {tab === 'questions' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[150px] flex-1">
                      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-soft" />
                      <Input
                        type="text"
                        inputMode="numeric"
                        aria-label="Tìm số câu"
                        placeholder="Tìm số câu (VD: 105)…"
                        value={qQuery}
                        onChange={(e) => setQQuery(e.target.value)}
                        className="h-9 rounded-lg pl-8 pr-7 text-xs"
                      />
                      {qQuery ? (
                        <button
                          type="button"
                          aria-label="Xóa số câu"
                          onClick={() => setQQuery('')}
                          className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded text-ink-soft hover:text-ink"
                        >
                          <X className="size-3" />
                        </button>
                      ) : null}
                    </div>

                    {isWhole && (analysis.data?.parts.length ?? 0) > 1 ? (
                      <SelectMenu
                        size="sm"
                        ariaLabel="Lọc theo Part"
                        value={qPart}
                        highlighted={qPart !== ''}
                        className="min-w-[8.5rem]"
                        options={[
                          { value: '', label: 'Tất cả Part' },
                          ...(analysis.data?.parts ?? []).map((code) => ({
                            value: code,
                            label: partName(code).split(' — ')[0] ?? code,
                          })),
                        ]}
                        onChange={setQPart}
                      />
                    ) : null}

                    <SelectMenu
                      size="sm"
                      ariaLabel="Lọc mức độ câu hỏi"
                      value={qLevel}
                      highlighted={qLevel !== 'all'}
                      className="min-w-[9.5rem]"
                      options={[
                        { value: 'all', label: 'Mọi mức độ' },
                        { value: 'weak', label: 'Yếu (< 60%)' },
                        { value: 'mid', label: 'Trung bình (60–79%)' },
                        { value: 'good', label: 'Tốt (≥ 80%)' },
                        { value: 'hasBlank', label: 'Có bỏ trống' },
                      ]}
                      onChange={setQLevel}
                    />

                    <SelectMenu
                      size="sm"
                      ariaLabel="Sắp xếp câu hỏi"
                      value={qSort}
                      highlighted={qSort !== 'accuracy-asc'}
                      className="min-w-[9.5rem]"
                      menuClassName="right-0 left-auto"
                      options={[
                        { value: 'accuracy-asc', label: 'Sai nhiều nhất' },
                        { value: 'number-asc', label: 'Số câu tăng dần' },
                        { value: 'number-desc', label: 'Số câu giảm dần' },
                        { value: 'blank-desc', label: 'Bỏ trống nhiều nhất' },
                        { value: 'time-desc', label: 'TG TB cao nhất' },
                      ]}
                      onChange={setQSort}
                    />
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[170px] flex-1">
                      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-soft" />
                      <Input
                        type="text"
                        aria-label="Tìm học viên"
                        placeholder="Tìm tên hoặc mã HV…"
                        value={sQuery}
                        onChange={(e) => setSQuery(e.target.value)}
                        className="h-9 rounded-lg pl-8 pr-7 text-xs"
                      />
                      {sQuery ? (
                        <button
                          type="button"
                          aria-label="Xóa từ khóa"
                          onClick={() => setSQuery('')}
                          className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded text-ink-soft hover:text-ink"
                        >
                          <X className="size-3" />
                        </button>
                      ) : null}
                    </div>

                    <SelectMenu
                      size="sm"
                      ariaLabel="Sắp xếp học viên"
                      value={effectiveStudentSort}
                      highlighted={effectiveStudentSort !== 'accuracy-asc'}
                      className="min-w-[9.5rem]"
                      menuClassName="right-0 left-auto"
                      options={[
                        { value: 'accuracy-asc', label: 'Yếu → Mạnh' },
                        { value: 'accuracy-desc', label: 'Mạnh → Yếu' },
                        ...(isWhole ? [{ value: 'score-desc' as const, label: 'Điểm cao nhất' }] : []),
                        { value: 'attempts-desc', label: 'Lượt làm nhiều nhất' },
                        { value: 'name-asc', label: 'Tên A → Z' },
                      ]}
                      onChange={setSSort}
                    />
                  </div>
                )}

                {tab === 'questions' ? (
                  activeQuestions.length === 0 ? (
                    <p className="rounded-xl border border-gold/25 bg-paper p-4 text-xs text-ink-soft">Chưa có câu hỏi nào trong phạm vi này.</p>
                  ) : filteredQuestions.length === 0 ? (
                    <p className="rounded-xl border border-gold/25 bg-paper p-4 text-xs text-ink-soft">Không có câu hỏi khớp bộ lọc.</p>
                  ) : (
                    <div className="ux-scroll max-h-96 overflow-auto rounded-xl border border-gold/30 bg-cream">
                      <table className="min-w-full text-left text-xs">
                        <thead className="sticky top-0 bg-paper text-[12px] text-ink-soft">
                          <tr className="border-b border-gold/25">
                            <th className="whitespace-nowrap px-3 py-2 font-semibold">Câu</th>
                            {isWhole ? <th className="whitespace-nowrap px-3 py-2 font-semibold">Part</th> : null}
                            <th className="whitespace-nowrap px-3 py-2 font-semibold">Tỷ lệ đúng</th>
                            <th className="whitespace-nowrap px-3 py-2 font-semibold">Bỏ trống</th>
                            <th className="whitespace-nowrap px-3 py-2 font-semibold">Sai phổ biến</th>
                            <th className="whitespace-nowrap px-3 py-2 text-right font-semibold">TG TB</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gold/20 tabular-nums">
                          {filteredQuestions.map((q) => {
                            const partCode = 'partCode' in q && typeof q.partCode === 'string' ? q.partCode : null
                            return (
                              <tr key={q.questionId} className="transition-colors hover:bg-paper/80">
                                <td className="whitespace-nowrap px-3 py-2 font-semibold text-ink">Câu {q.questionNumber}</td>
                                {isWhole ? (
                                  <td className="whitespace-nowrap px-3 py-2 text-ink-soft">
                                    {partCode ? shortPartLabel(partCode) : '—'}
                                  </td>
                                ) : null}
                                <td className="whitespace-nowrap px-3 py-2">
                                  <span className={accuracyClass(q.accuracy)}>{q.accuracy !== null ? `${q.accuracy}%` : '—'}</span>
                                  <span className="ml-1.5 text-ink-soft">({q.correct}/{q.answered})</span>
                                </td>
                                <td className="whitespace-nowrap px-3 py-2 text-ink-soft">{q.blank}</td>
                                <td className="whitespace-nowrap px-3 py-2 text-ink-soft">
                                  {q.topWrongOptionKey ? `${q.topWrongOptionKey} (${q.topWrongCount})` : '—'}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2 text-right text-ink-soft">
                                  {q.avgSeconds !== null ? `${q.avgSeconds}s` : '—'}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : activeStudents.length === 0 ? (
                  <p className="rounded-xl border border-gold/25 bg-paper p-4 text-xs text-ink-soft">Chưa có học viên nào nộp phần này.</p>
                ) : filteredStudents.length === 0 ? (
                  <p className="rounded-xl border border-gold/25 bg-paper p-4 text-xs text-ink-soft">Không có học viên khớp bộ lọc.</p>
                ) : (
                  <div className="ux-scroll max-h-96 overflow-auto rounded-xl border border-gold/30 bg-cream">
                    <table className="min-w-full text-left text-xs">
                      <thead className="sticky top-0 bg-paper text-[12px] text-ink-soft">
                        <tr className="border-b border-gold/25">
                          <th className="whitespace-nowrap px-3 py-2 font-semibold">Học viên</th>
                          <th className="whitespace-nowrap px-3 py-2 font-semibold">Lượt</th>
                          {isWhole ? <th className="whitespace-nowrap px-3 py-2 font-semibold">Điểm (Cao / Gần)</th> : null}
                          <th className="whitespace-nowrap px-3 py-2 font-semibold">Tỷ lệ đúng</th>
                          <th className="whitespace-nowrap px-3 py-2 font-semibold">TG TB</th>
                          <th className="whitespace-nowrap px-3 py-2 text-right font-semibold" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gold/20 tabular-nums">
                        {filteredStudents.map((s) => {
                          const bestScore = 'bestScore' in s ? (s.bestScore as number | null) : null
                          const latestScore = 'latestScore' in s ? (s.latestScore as number | null) : null
                          return (
                            <tr key={s.userId} className="transition-colors hover:bg-paper/80">
                              <td className="whitespace-nowrap px-3 py-2">
                                <span className="font-semibold text-ink">{s.fullName}</span>
                                {s.studentCode ? <span className="ml-1.5 text-ink-soft">· {s.studentCode}</span> : null}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-ink-soft">{s.attempts}</td>
                              {isWhole ? (
                                <td className="whitespace-nowrap px-3 py-2 text-ink-soft">
                                  {bestScore !== null ? `${bestScore} / ${latestScore ?? '—'}` : '—'}
                                </td>
                              ) : null}
                              <td className="whitespace-nowrap px-3 py-2">
                                <span className={accuracyClass(s.accuracy)}>{s.accuracy !== null ? `${s.accuracy}%` : '—'}</span>
                                <span className="ml-1.5 text-ink-soft">({s.correct}/{s.answered})</span>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-ink-soft">
                                {s.avgSeconds !== null ? `${s.avgSeconds}s` : '—'}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right">
                                <Link
                                  to={`/admin/students/${s.userId}`}
                                  className={buttonClasses('paper', 'h-7 rounded-lg px-2.5 py-0.5 text-[12px]')}
                                >
                                  Hồ sơ
                                </Link>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
