import { buttonClasses } from '@/components/ui/Button'
import { InlineLoading, PageLoading } from '@/components/ui/LoadingScreen'
import { Card, Input } from '@/components/ui/Primitives'
import { SelectMenu } from '@/components/ui/SelectMenu'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { useClassReport, useExamReport } from '@/features/progress/progress.queries'
import { buildPageItems } from '@/features/teacher/users/pagination'
import { cn } from '@/lib/cn'
import {
  INACTIVE_AFTER_DAYS,
  SUPPORT_ACCURACY_BELOW,
  type ExamReportItemDto,
  type InactiveStudentDto,
  type SupportReason,
} from '@toeic/shared'
import { ChevronRight, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ExamReportDrawer } from './ExamReportDrawer'
import {
  filterAndSortExams,
  filterSupportStudents,
  isWeakAccuracy,
  shortPartLabel,
  type ExamActivityFilter,
  type ExamReportSortOption,
  type SupportReasonFilter,
} from './report-analysis'

const EXAMS_PAGE_SIZE = 12
const SUPPORT_PAGE_SIZE = 15

const when = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

type ReportTab = 'exams' | 'attention'

type DrawerTarget = {
  examId: string
  scope: 'ALL' | string
}

export function ReportsPage() {
  const location = useLocation()
  const { data, isPending, error } = useExamReport()
  const support = useClassReport()

  const [tabOverride, setTabOverride] = useState<{ hash: string; tab: ReportTab } | null>(null)
  const activeTab: ReportTab =
    tabOverride?.hash === location.hash ? tabOverride.tab : location.hash === '#luu-tam' ? 'attention' : 'exams'
  const setActiveTab = (tab: ReportTab) => setTabOverride({ hash: location.hash, tab })

  const [examQuery, setExamQuery] = useState('')
  const [examActivity, setExamActivity] = useState<ExamActivityFilter>('all')
  const [examSort, setExamSort] = useState<ExamReportSortOption>('attempts-desc')
  const [examPage, setExamPage] = useState(1)

  const [supportQuery, setSupportQuery] = useState('')
  const [supportReason, setSupportReason] = useState<SupportReasonFilter>('ALL')
  const [supportPage, setSupportPage] = useState(1)

  const [drawerTarget, setDrawerTarget] = useState<DrawerTarget | null>(null)

  const exams = useMemo(() => data?.exams ?? [], [data?.exams])
  const hasArchived = useMemo(() => exams.some((e) => e.status === 'ARCHIVED'), [exams])

  const filteredExams = useMemo(
    () => filterAndSortExams(exams, { query: examQuery, activity: examActivity, sort: examSort }),
    [exams, examQuery, examActivity, examSort],
  )

  const examPages = Math.max(1, Math.ceil(filteredExams.length / EXAMS_PAGE_SIZE))
  const safeExamPage = Math.min(examPage, examPages)
  const pagedExams = filteredExams.slice((safeExamPage - 1) * EXAMS_PAGE_SIZE, safeExamPage * EXAMS_PAGE_SIZE)

  const supportItems = useMemo(() => support.data?.inactive ?? [], [support.data?.inactive])
  const filteredSupport = useMemo(
    () => filterSupportStudents(supportItems, { query: supportQuery, reason: supportReason }),
    [supportItems, supportQuery, supportReason],
  )

  const supportPages = Math.max(1, Math.ceil(filteredSupport.length / SUPPORT_PAGE_SIZE))
  const safeSupportPage = Math.min(supportPage, supportPages)
  const pagedSupport = filteredSupport.slice((safeSupportPage - 1) * SUPPORT_PAGE_SIZE, safeSupportPage * SUPPORT_PAGE_SIZE)

  const drawerExam = drawerTarget ? (exams.find((e) => e.id === drawerTarget.examId) ?? null) : null

  if (isPending) return <PageLoading message="Đang tải báo cáo…" />
  if (error || !data) return <QueryErrorRedirect error={error} />

  const examsWithAttempts = exams.filter((exam) => exam.attempts > 0).length
  const attempts = exams.reduce((sum, exam) => sum + exam.attempts, 0)
  const answered = exams.reduce((sum, exam) => sum + exam.answered, 0)
  const correct = exams.reduce((sum, exam) => sum + exam.correct, 0)
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : null
  const attentionCount = support.data?.inactiveCount ?? 0

  const hasExamFilters = examQuery.trim().length > 0 || examActivity !== 'all' || examSort !== 'attempts-desc'

  const reasonCounts: Record<SupportReasonFilter, number> = {
    ALL: supportItems.length,
    OVERDUE: supportItems.filter((s) => s.reasons.includes('OVERDUE')).length,
    LOW_ACCURACY: supportItems.filter((s) => s.reasons.includes('LOW_ACCURACY')).length,
    INACTIVE: supportItems.filter((s) => s.reasons.includes('INACTIVE')).length,
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="serif text-2xl sm:text-3xl">Báo cáo học tập</h1>
        <p className="mt-1 text-xs text-ink-soft">
          Tổng hợp lượt nộp, tỷ lệ đúng theo bộ đề và danh sách học viên cần lưu tâm.
        </p>
      </header>

      <Card className="overflow-hidden">
        <div className="grid grid-cols-2 divide-y divide-gold/25 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
          <div className="px-4 py-3.5">
            <p className="text-xs text-ink-soft">Bộ đề có bài nộp</p>
            <p className="mt-1 text-xl font-bold text-ink tabular-nums sm:text-2xl">
              {examsWithAttempts} <span className="text-sm font-medium text-ink-soft">/ {exams.length}</span>
            </p>
            <p className="mt-0.5 text-[12px] text-ink-soft">{exams.length} đề trong báo cáo</p>
          </div>
          <div className="px-4 py-3.5">
            <p className="text-xs text-ink-soft">Tổng lượt nộp</p>
            <p className="mt-1 text-xl font-bold text-ink tabular-nums sm:text-2xl">{attempts.toLocaleString('vi-VN')}</p>
            <p className="mt-0.5 text-[12px] text-ink-soft">
              {support.data ? `${support.data.week.attempts} lượt tuần này` : 'Bài đã nộp hoặc hết giờ'}
            </p>
          </div>
          <div className="px-4 py-3.5">
            <p className="text-xs text-ink-soft">Tỷ lệ đúng chung</p>
            <p className="mt-1 text-xl font-bold text-ink tabular-nums sm:text-2xl">
              {accuracy === null ? '—' : `${accuracy}%`}
            </p>
            <p className="mt-0.5 text-[12px] text-ink-soft">
              {support.data?.accuracy30d !== null && support.data?.accuracy30d !== undefined
                ? `30 ngày qua: ${support.data.accuracy30d}%`
                : 'Trên các bài đã nộp'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('attention')}
            className="px-4 py-3.5 text-left transition-colors hover:bg-paper/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-button/50"
          >
            <p className="flex items-center gap-1.5 text-xs text-ink-soft">
              {attentionCount > 0 ? <span className="size-2 rounded-full bg-danger" aria-hidden="true" /> : null}
              Học viên cần lưu tâm
            </p>
            <p className="mt-1 text-xl font-bold text-ink tabular-nums sm:text-2xl">
              {support.isPending ? '—' : attentionCount}
            </p>
            <p className="mt-0.5 text-[12px] text-ink-soft">Xem danh sách theo dõi →</p>
          </button>
        </div>
      </Card>

      <div id="luu-tam" className="scroll-mt-20 flex items-center gap-1.5 border-b border-gold/30 pb-3" role="tablist" aria-label="Mục báo cáo">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'exams'}
          onClick={() => setActiveTab('exams')}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
            activeTab === 'exams' ? 'bg-button text-button-ink' : 'text-ink-soft hover:bg-paper-2 hover:text-ink',
          )}
        >
          <span>Theo bộ đề</span>
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums',
              activeTab === 'exams' ? 'bg-white/20 text-button-ink' : 'bg-paper-2 text-ink-soft',
            )}
          >
            {exams.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'attention'}
          onClick={() => setActiveTab('attention')}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
            activeTab === 'attention' ? 'bg-button text-button-ink' : 'text-ink-soft hover:bg-paper-2 hover:text-ink',
          )}
        >
          <span>Cần lưu tâm</span>
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums',
              activeTab === 'attention'
                ? 'bg-white/20 text-button-ink'
                : attentionCount > 0
                  ? 'bg-danger-soft/75 text-danger'
                  : 'bg-paper-2 text-ink-soft',
            )}
          >
            {support.isPending ? '—' : attentionCount}
          </span>
        </button>
      </div>

      {activeTab === 'exams' ? (
        <section className="space-y-3" aria-label="Báo cáo theo bộ đề">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative min-w-0 flex-1 sm:max-w-xs">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
              <Input
                type="search"
                aria-label="Tìm tên đề hoặc mã đề"
                value={examQuery}
                onChange={(e) => {
                  setExamQuery(e.target.value)
                  setExamPage(1)
                }}
                placeholder="Tìm tên đề hoặc mã đề…"
                className="h-9 rounded-lg pl-9 pr-8 text-xs [&::-webkit-search-cancel-button]:hidden"
              />
              {examQuery ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setExamQuery('')
                    setExamPage(1)
                  }}
                  className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-ink-soft transition hover:bg-paper-2 hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SelectMenu
                size="sm"
                ariaLabel="Lọc trạng thái nộp bài"
                value={examActivity}
                highlighted={examActivity !== 'all'}
                className="min-w-[9.5rem]"
                options={[
                  { value: 'all', label: 'Tất cả đề' },
                  { value: 'withAttempts', label: 'Đã có bài nộp' },
                  { value: 'noAttempts', label: 'Chưa có bài nộp' },
                  ...(hasArchived ? [{ value: 'archived' as const, label: 'Đã lưu trữ' }] : []),
                ]}
                onChange={(val) => {
                  setExamActivity(val)
                  setExamPage(1)
                }}
              />

              <SelectMenu
                size="sm"
                ariaLabel="Sắp xếp bộ đề"
                value={examSort}
                highlighted={examSort !== 'attempts-desc'}
                className="min-w-[10.5rem]"
                menuClassName="right-0 left-auto"
                options={[
                  { value: 'attempts-desc', label: 'Lượt nộp nhiều nhất' },
                  { value: 'latest-desc', label: 'Nộp gần nhất' },
                  { value: 'accuracy-asc', label: 'Tỷ lệ đúng thấp → cao' },
                  { value: 'score-asc', label: 'Điểm TB thấp → cao' },
                  { value: 'title-asc', label: 'Tên đề A → Z' },
                ]}
                onChange={(val) => {
                  setExamSort(val)
                  setExamPage(1)
                }}
              />

              {hasExamFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setExamQuery('')
                    setExamActivity('all')
                    setExamSort('attempts-desc')
                    setExamPage(1)
                  }}
                  className="h-9 rounded-lg px-2.5 text-xs font-semibold text-gold-deep transition hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                >
                  Đặt lại
                </button>
              ) : null}
            </div>
          </div>

          {exams.length === 0 ? (
            <Card className="p-6 text-center text-sm text-ink-soft">Chưa có bộ đề nào để báo cáo.</Card>
          ) : filteredExams.length === 0 ? (
            <Card className="p-6 text-center text-sm text-ink-soft">
              Không tìm thấy bộ đề khớp với bộ lọc đang chọn.
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="hidden overflow-x-auto md:block">
                <table className="min-w-full text-left text-xs">
                  <thead className="border-b border-gold/25 bg-paper text-[12px] text-ink-soft">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Bộ đề</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Lượt nộp</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Điểm TB</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Tỷ lệ đúng</th>
                      <th className="px-3 py-2.5 font-semibold">Theo Part</th>
                      <th className="px-4 py-2.5 text-right font-semibold" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gold/20">
                    {pagedExams.map((exam) => (
                      <ExamTableRow
                        key={exam.id}
                        exam={exam}
                        onOpen={(scope) => setDrawerTarget({ examId: exam.id, scope })}
                      />
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-gold/20 md:hidden">
                {pagedExams.map((exam) => (
                  <ExamMobileRow
                    key={exam.id}
                    exam={exam}
                    onOpen={(scope) => setDrawerTarget({ examId: exam.id, scope })}
                  />
                ))}
              </div>

              <PaginationFooter
                page={safeExamPage}
                pages={examPages}
                pageSize={EXAMS_PAGE_SIZE}
                total={filteredExams.length}
                unit="bộ đề"
                onPageChange={setExamPage}
              />
            </Card>
          )}
        </section>
      ) : (
        <section className="space-y-3" aria-label="Học viên cần lưu tâm">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="ux-scroll flex items-center gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Lọc lý do lưu tâm">
              {(
                [
                  ['ALL', 'Tất cả'],
                  ['OVERDUE', 'Quá hạn nộp'],
                  ['LOW_ACCURACY', `Đúng < ${SUPPORT_ACCURACY_BELOW}%`],
                  ['INACTIVE', `Ngừng ≥ ${INACTIVE_AFTER_DAYS} ngày`],
                ] as const
              ).map(([key, label]) => {
                const active = supportReason === key
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSupportReason(key)
                      setSupportPage(1)
                    }}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                      active
                        ? 'border-button bg-button text-button-ink'
                        : 'border-gold/35 bg-cream text-ink-soft hover:bg-paper hover:text-ink',
                    )}
                  >
                    <span>{label}</span>
                    <span className="tabular-nums opacity-80">{reasonCounts[key]}</span>
                  </button>
                )
              })}
            </div>

            <div className="relative min-w-0 sm:w-64">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
              <Input
                type="search"
                aria-label="Tìm học viên cần lưu tâm"
                value={supportQuery}
                onChange={(e) => {
                  setSupportQuery(e.target.value)
                  setSupportPage(1)
                }}
                placeholder="Tìm tên hoặc mã học viên…"
                className="h-9 rounded-lg pl-9 pr-8 text-xs [&::-webkit-search-cancel-button]:hidden"
              />
              {supportQuery ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setSupportQuery('')
                    setSupportPage(1)
                  }}
                  className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-ink-soft transition hover:bg-paper-2 hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          {support.isPending ? <InlineLoading message="Đang tải danh sách…" /> : null}
          {support.isError ? (
            <p className="rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-xs text-danger" role="alert">
              Không tải được danh sách học viên cần lưu tâm.
            </p>
          ) : null}
          {support.data ? (
            <>
              <InactiveList items={pagedSupport} total={filteredSupport.length} />
              {supportPages > 1 ? (
                <Card className="overflow-hidden">
                  <PaginationFooter
                    page={safeSupportPage}
                    pages={supportPages}
                    pageSize={SUPPORT_PAGE_SIZE}
                    total={filteredSupport.length}
                    unit="học viên"
                    onPageChange={setSupportPage}
                  />
                </Card>
              ) : null}
            </>
          ) : null}
        </section>
      )}

      {drawerExam ? (
        <ExamReportDrawer
          key={`${drawerExam.id}:${drawerTarget?.scope ?? 'ALL'}`}
          exam={drawerExam}
          initialScope={drawerTarget?.scope ?? 'ALL'}
          onClose={() => setDrawerTarget(null)}
        />
      ) : null}
    </div>
  )
}

function ExamTableRow({
  exam,
  onOpen,
}: {
  exam: ExamReportItemDto
  onOpen: (scope: 'ALL' | string) => void
}) {
  const weak = isWeakAccuracy(exam.accuracy)
  return (
    <tr
      onClick={() => onOpen('ALL')}
      className="cursor-pointer transition-colors hover:bg-paper/80"
    >
      <td className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink">{exam.title}</span>
          {exam.status === 'ARCHIVED' ? (
            <span className="rounded-md border border-gold/35 bg-paper px-1.5 py-0.5 text-[11px] font-medium text-ink-soft">
              Đã lưu trữ
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
          {exam.code} · {exam.totalQuestions} câu ·{' '}
          {exam.lastSubmittedAt ? `nộp ${when.format(new Date(exam.lastSubmittedAt))}` : 'chưa có bài nộp'}
        </p>
      </td>
      <td className="whitespace-nowrap px-3 py-3 tabular-nums">
        {exam.attempts > 0 ? (
          <div>
            <span className="font-semibold text-ink">{exam.attempts}</span>
            <span className="ml-1.5 text-ink-soft">({exam.students} HV)</span>
          </div>
        ) : (
          <span className="text-ink-soft">0</span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-3 font-semibold text-ink tabular-nums">
        {exam.averageScore ?? '—'}
      </td>
      <td className="whitespace-nowrap px-3 py-3 tabular-nums">
        {exam.accuracy !== null ? (
          <div className="flex items-center gap-2">
            <span className={cn('w-9 font-semibold', weak ? 'text-danger' : 'text-ink')}>{exam.accuracy}%</span>
            <div className="h-1.5 w-14 overflow-hidden rounded-full bg-ink/8 dark:bg-white/10">
              <div
                className={cn('h-full rounded-full', weak ? 'bg-danger-fill/75' : 'bg-button/70')}
                style={{ width: `${exam.accuracy}%` }}
              />
            </div>
          </div>
        ) : (
          <span className="text-ink-soft">—</span>
        )}
      </td>
      <td className="px-3 py-3">
        {exam.parts.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {exam.parts.map((part) => {
              const partWeak = isWeakAccuracy(part.accuracy)
              return (
                <button
                  key={part.partCode}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpen(part.partCode)
                  }}
                  className={cn(
                    'rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                    partWeak
                      ? 'border-danger/30 bg-danger-soft/60 text-danger hover:bg-danger-soft'
                      : 'border-gold/35 bg-paper text-ink-soft hover:border-button/50 hover:text-ink',
                  )}
                >
                  {shortPartLabel(part.partCode)} {part.accuracy !== null ? `${part.accuracy}%` : '—'}
                </button>
              )
            })}
          </div>
        ) : (
          <span className="text-ink-soft">—</span>
        )}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onOpen('ALL')
          }}
          className={buttonClasses('paper', 'inline-flex h-8 items-center gap-1 rounded-lg px-2.5 py-1 text-xs')}
        >
          Phân tích
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </button>
      </td>
    </tr>
  )
}

function ExamMobileRow({
  exam,
  onOpen,
}: {
  exam: ExamReportItemDto
  onOpen: (scope: 'ALL' | string) => void
}) {
  const weak = isWeakAccuracy(exam.accuracy)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen('ALL')}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen('ALL')
        }
      }}
      className="space-y-2 px-4 py-3 transition-colors hover:bg-paper/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-button/50"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{exam.title}</p>
          <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
            {exam.code} · {exam.totalQuestions} câu
            {exam.status === 'ARCHIVED' ? ' · Đã lưu trữ' : ''}
          </p>
        </div>
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-ink-soft" aria-hidden="true" />
      </div>

      <p className="text-xs text-ink-soft tabular-nums">
        <strong className="text-ink">{exam.attempts}</strong> lượt ({exam.students} HV) · TB{' '}
        <strong className="text-ink">{exam.averageScore ?? '—'}</strong> · Đúng{' '}
        <strong className={weak ? 'text-danger' : 'text-ink'}>{exam.accuracy !== null ? `${exam.accuracy}%` : '—'}</strong>
      </p>

      {exam.parts.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {exam.parts.map((part) => {
            const partWeak = isWeakAccuracy(part.accuracy)
            return (
              <button
                key={part.partCode}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpen(part.partCode)
                }}
                className={cn(
                  'rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums transition',
                  partWeak
                    ? 'border-danger/30 bg-danger-soft/60 text-danger'
                    : 'border-gold/35 bg-paper text-ink-soft',
                )}
              >
                {shortPartLabel(part.partCode)} {part.accuracy !== null ? `${part.accuracy}%` : '—'}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

function PaginationFooter({
  page,
  pages,
  pageSize,
  total,
  unit,
  onPageChange,
}: {
  page: number
  pages: number
  pageSize: number
  total: number
  unit: string
  onPageChange: (next: number) => void
}) {
  if (total === 0) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gold/25 px-4 py-2.5 text-xs text-ink-soft">
      <span className="tabular-nums">
        Hiển thị {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} / {total} {unit}
      </span>
      {pages > 1 ? (
        <div className="flex items-center gap-1">
          {buildPageItems(page, pages).map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`ellipsis-${idx}`} className="px-1.5 select-none" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                aria-current={item === page ? 'page' : undefined}
                onClick={() => onPageChange(item)}
                className={cn(
                  'grid size-8 place-items-center rounded-lg text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  item === page ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft hover:text-ink',
                )}
              >
                {item}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  )
}

function reasonPill(student: InactiveStudentDto, reason: SupportReason): { label: string; className: string } {
  if (reason === 'OVERDUE') {
    return {
      label: `Quá hạn ${student.overdueCount} bài`,
      className: 'border-danger/25 bg-danger-soft/65 text-danger',
    }
  }
  if (reason === 'LOW_ACCURACY') {
    return {
      label: `Đúng ${student.accuracy}%`,
      className: 'border-warn/25 bg-warn-soft/70 text-warn',
    }
  }
  return {
    label: student.lastActivityAt ? `${student.daysInactive} ngày chưa làm` : 'Chưa làm bài nào',
    className: 'border-gold/35 bg-paper text-ink-soft',
  }
}

export function InactiveList({ items, total }: { items: InactiveStudentDto[]; total: number }) {
  if (items.length === 0) {
    return (
      <p className="mt-3 rounded-xl border border-gold/25 bg-paper p-4 text-xs text-ink-soft">
        Không có học viên nào cần lưu tâm.
      </p>
    )
  }
  return (
    <>
      <ul className="mt-3 divide-y divide-gold/20 overflow-hidden rounded-xl border border-gold/30 bg-cream">
        {items.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-paper/70">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-ink">{s.fullName}</span>
                {s.studentCode ? <span className="text-xs text-ink-soft tabular-nums">{s.studentCode}</span> : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {s.reasons.map((reason) => {
                  const pill = reasonPill(s, reason)
                  return (
                    <span
                      key={reason}
                      className={cn('rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums', pill.className)}
                    >
                      {pill.label}
                    </span>
                  )
                })}
              </div>
            </div>
            <Link
              to={`/admin/students/${s.id}`}
              className={buttonClasses('paper', 'h-8 shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs')}
            >
              Hồ sơ
            </Link>
          </li>
        ))}
      </ul>
      {total > items.length ? (
        <p className="mt-2.5 text-xs text-ink-soft tabular-nums">
          Hiển thị {items.length}/{total} học viên.
        </p>
      ) : null}
    </>
  )
}
