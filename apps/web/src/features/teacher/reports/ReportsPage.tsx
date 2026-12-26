import { buttonClasses } from '@/components/ui/Button'
import { InlineLoading, PageLoading } from '@/components/ui/LoadingScreen'
import { Card, ProgressBar } from '@/components/ui/Primitives'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { partName } from '@/features/exams/exams.queries'
import { useClassReport, useExamAnalysis, useExamPartDetail, useExamReport } from '@/features/progress/progress.queries'
import { cn } from '@/lib/cn'
import { INACTIVE_AFTER_DAYS, SUPPORT_ACCURACY_BELOW, type ExamReportItemDto, type InactiveStudentDto, type SupportReason } from '@toeic/shared'
import { BarChart3, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  filterAndSortQuestions,
  filterAndSortStudents,
  type QuestionLevelFilter,
  type QuestionSortOption,
  type StudentSortOption,
} from './report-analysis'

const when = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

export function ReportsPage() {
  const { data, isPending, error } = useExamReport()
  const support = useClassReport()

  if (isPending) return <PageLoading message="Đang tải báo cáo…" />
  if (error || !data) return <QueryErrorRedirect error={error} />

  const exams = data.exams
  const attempts = exams.reduce((sum, exam) => sum + exam.attempts, 0)
  const answered = exams.reduce((sum, exam) => sum + exam.answered, 0)
  const correct = exams.reduce((sum, exam) => sum + exam.correct, 0)
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : null

  return (
    <div className="space-y-6">
      <header>
        <h1 className="serif text-3xl sm:text-4xl">Báo cáo theo bộ đề</h1>
        <p className="mt-2 text-sm text-ink-soft">Mỗi bộ đề đã xuất bản: số lượt nộp, tỷ lệ đúng và part yếu nhất.</p>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <Kpi label="Bộ đề" value={String(exams.length)} meta="Đề đã xuất bản và đề đã có bài nộp" />
        <Kpi label="Lượt nộp" value={String(attempts)} meta="Bài đã nộp hoặc hết giờ" />
        <Kpi label="Tỷ lệ đúng" value={accuracy === null ? '—' : `${accuracy}%`} meta="Trên các câu của bài đã nộp" />
      </div>

      <Card className="scroll-mt-24 p-6" id="luu-tam">
        <h2 className="serif text-2xl">Học viên cần lưu tâm</h2>
        <p className="mt-1 text-xs text-ink-soft">
          Tỉ lệ đúng dưới {SUPPORT_ACCURACY_BELOW}%, từ {INACTIVE_AFTER_DAYS} ngày không làm bài, hoặc bài giao đã quá hạn mà chưa nộp.
        </p>
        {support.isPending ? <InlineLoading message="Đang tải danh sách…" className="mt-3" /> : null}
        {support.isError ? <p className="mt-3 text-sm text-coral">Không tải được danh sách học viên cần lưu tâm.</p> : null}
        {support.data ? <InactiveList items={support.data.inactive} total={support.data.inactiveCount} /> : null}
      </Card>

      {exams.length === 0 ? <p className="rounded-2xl bg-paper p-4 text-sm text-ink-soft">Chưa có bộ đề nào để báo cáo.</p> : null}

      <div className="space-y-4">
        {exams.map((exam) => (
          <ExamCard key={exam.id} exam={exam} />
        ))}
      </div>
    </div>
  )
}

function partBarTone(accuracy: number | null): string {
  if (accuracy === null) return 'bg-ink-soft/30'
  if (accuracy >= 80) return 'bg-success-fill'
  if (accuracy >= 60) return 'bg-warn'
  return 'bg-danger-fill'
}

function accuracyTextTone(accuracy: number | null): string {
  if (accuracy === null) return 'text-ink-soft'
  if (accuracy >= 80) return 'text-success font-semibold'
  if (accuracy >= 60) return 'text-warn font-semibold'
  return 'text-danger font-semibold'
}

function ExamCard({ exam }: { exam: ExamReportItemDto }) {
  const [openPart, setOpenPart] = useState<string | null>(null)
  const [analysisOpen, setAnalysisOpen] = useState(false)

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-wide text-gold-deep uppercase">{exam.code}{exam.status === 'ARCHIVED' ? ' • Đã lưu trữ' : ''}</p>
          <h2 className="serif mt-1 text-2xl">{exam.title}</h2>
          <p className="mt-1 text-xs text-ink-soft">
            {exam.totalQuestions} câu
            {exam.lastSubmittedAt ? ` • nộp gần nhất ${when.format(new Date(exam.lastSubmittedAt))}` : ' • chưa có bài nộp'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {exam.weakestPart ? (
            <p className="rounded-full bg-paper px-3 py-1 text-xs text-ink-soft">
              Part yếu: {partName(exam.weakestPart.partCode)} • {exam.weakestPart.accuracy}%
            </p>
          ) : null}
          <button
            type="button"
            aria-expanded={analysisOpen}
            onClick={() => setAnalysisOpen((v) => !v)}
            className={buttonClasses(analysisOpen ? 'navy' : 'paper', 'inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-xs')}
          >
            <BarChart3 className="size-3.5" />
            Phân tích đề
            <ChevronDown className={cn('size-3.5 transition-transform duration-200', analysisOpen && 'rotate-180')} />
          </button>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Học viên đã làm" value={String(exam.students)} />
        <Stat label="Lượt nộp" value={String(exam.attempts)} />
        <Stat label="Tỷ lệ đúng" value={exam.accuracy === null ? '—' : `${exam.accuracy}%`} />
        <Stat label="Điểm trung bình" value={exam.averageScore === null ? '—' : String(exam.averageScore)} />
      </div>
      {analysisOpen ? <ExamAnalysisPanel examId={exam.id} /> : null}
      {exam.parts.length > 0 ? (
        <div className="mt-4 grid gap-2">
          {exam.parts.map((part) => {
            const expanded = openPart === part.partCode
            return (
              <div key={part.partCode} className="rounded-xl border border-transparent transition-colors hover:border-gold/30">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenPart(expanded ? null : part.partCode)}
                  className="w-full cursor-pointer rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-paper/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <ChevronDown className={cn('size-4 shrink-0 text-ink-soft transition-transform duration-200', expanded && 'rotate-180')} />
                      {partName(part.partCode)}
                    </span>
                    <span className="tabular-nums text-ink-soft">
                      {part.correct}/{part.answered} • <span className={accuracyTextTone(part.accuracy)}>{part.accuracy ?? 0}%</span>
                    </span>
                  </div>
                  <ProgressBar
                    className="mt-1.5"
                    value={part.accuracy ?? 0}
                    label={partName(part.partCode)}
                    fillClassName={partBarTone(part.accuracy)}
                  />
                </button>
                {expanded ? <PartDetailPanel examId={exam.id} partCode={part.partCode} /> : null}
              </div>
            )
          })}
        </div>
      ) : null}
    </Card>
  )
}

function ExamAnalysisPanel({ examId }: { examId: string }) {
  const analysis = useExamAnalysis(examId, true)
  const [tab, setTab] = useState<'questions' | 'students'>('questions')
  const [qQuery, setQQuery] = useState('')
  const [qPart, setQPart] = useState('')
  const [qLevel, setQLevel] = useState<QuestionLevelFilter>('all')
  const [qSort, setQSort] = useState<QuestionSortOption>('accuracy-asc')
  const [sQuery, setSQuery] = useState('')
  const [sSort, setSSort] = useState<StudentSortOption>('accuracy-asc')

  if (analysis.isPending) {
    return (
      <div className="mt-4 rounded-xl bg-paper px-4 py-3">
        <InlineLoading size="xs" message="Đang tải phân tích toàn đề…" />
      </div>
    )
  }
  if (analysis.isError || !analysis.data) {
    return <div className="mt-4 rounded-xl bg-danger-soft px-4 py-3 text-xs text-danger">Không tải được phân tích toàn đề.</div>
  }

  const data = analysis.data
  const maxBucket = Math.max(1, ...data.scoreDistribution.map((b) => b.count))
  const totalScored = data.scoreDistribution.reduce((sum, b) => sum + b.count, 0)
  const filteredQuestions = filterAndSortQuestions(data.questions, { query: qQuery, level: qLevel, partCode: qPart || undefined, sort: qSort })
  const filteredStudents = filterAndSortStudents(data.students, { query: sQuery, sort: sSort })

  return (
    <div className="mt-4 space-y-4 rounded-2xl border border-gold/30 bg-paper p-4 text-sm">
      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-cream px-3 py-2.5">
            <p className="text-[11px] text-ink-soft">Điểm cao nhất</p>
            <p className="serif mt-1 text-xl tabular-nums text-success">{data.highestScore ?? '—'}</p>
          </div>
          <div className="rounded-xl bg-cream px-3 py-2.5">
            <p className="text-[11px] text-ink-soft">Trung bình</p>
            <p className="serif mt-1 text-xl tabular-nums">{data.averageScore ?? '—'}</p>
          </div>
          <div className="rounded-xl bg-cream px-3 py-2.5">
            <p className="text-[11px] text-ink-soft">Điểm thấp nhất</p>
            <p className="serif mt-1 text-xl tabular-nums text-danger">{data.lowestScore ?? '—'}</p>
          </div>
        </div>
        <div className="rounded-xl bg-cream px-3.5 py-2.5">
          <div className="flex items-center justify-between text-xs text-ink-soft">
            <span className="font-semibold text-ink">Phổ điểm ({totalScored} lượt có điểm)</span>
          </div>
          <div className="mt-2 grid gap-1.5">
            {data.scoreDistribution.map((bucket) => {
              const width = totalScored > 0 ? Math.round((bucket.count / maxBucket) * 100) : 0
              return (
                <div key={bucket.label} className="grid grid-cols-[58px_1fr_32px] items-center gap-2 text-xs tabular-nums">
                  <span className="text-ink-soft">{bucket.label}</span>
                  <div className="h-2 overflow-hidden rounded-full bg-paper-2">
                    <div className="h-full rounded-full bg-button transition-[width] duration-300" style={{ width: `${width}%` }} />
                  </div>
                  <span className="text-right font-semibold">{bucket.count}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-full bg-paper-2 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('questions')}
            className={cn(
              'rounded-full px-3 py-1 font-semibold transition',
              tab === 'questions' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
            )}
          >
            Câu hỏi toàn đề ({data.questions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('students')}
            className={cn(
              'rounded-full px-3 py-1 font-semibold transition',
              tab === 'students' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
            )}
          >
            Học viên ({data.students.length})
          </button>
        </div>

        {tab === 'questions' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              inputMode="numeric"
              aria-label="Tìm số câu trong đề"
              placeholder="Tìm số câu (VD: 105)…"
              value={qQuery}
              onChange={(e) => setQQuery(e.target.value)}
              className="h-8 w-40 rounded-lg border border-gold/35 bg-cream px-2.5 text-xs text-ink outline-none focus:border-button"
            />
            {data.parts.length > 1 ? (
              <select
                aria-label="Lọc theo Part"
                value={qPart}
                onChange={(e) => setQPart(e.target.value)}
                className="h-8 rounded-lg border border-gold/35 bg-cream px-2 text-xs text-ink outline-none focus:border-button"
              >
                <option value="">Tất cả Part</option>
                {data.parts.map((code) => (
                  <option key={code} value={code}>{partName(code)}</option>
                ))}
              </select>
            ) : null}
            <select
              aria-label="Lọc mức độ câu hỏi"
              value={qLevel}
              onChange={(e) => setQLevel(e.target.value as QuestionLevelFilter)}
              className="h-8 rounded-lg border border-gold/35 bg-cream px-2 text-xs text-ink outline-none focus:border-button"
            >
              <option value="all">Mọi mức độ</option>
              <option value="weak">Yếu (&lt; 60%)</option>
              <option value="mid">Trung bình (60–79%)</option>
              <option value="good">Tốt (≥ 80%)</option>
              <option value="hasBlank">Có bỏ trống</option>
            </select>
            <select
              aria-label="Sắp xếp câu hỏi"
              value={qSort}
              onChange={(e) => setQSort(e.target.value as QuestionSortOption)}
              className="h-8 rounded-lg border border-gold/35 bg-cream px-2 text-xs text-ink outline-none focus:border-button"
            >
              <option value="accuracy-asc">Sai nhiều nhất</option>
              <option value="number-asc">Số câu tăng dần</option>
              <option value="number-desc">Số câu giảm dần</option>
              <option value="blank-desc">Bỏ trống nhiều nhất</option>
              <option value="time-desc">TG TB cao nhất</option>
            </select>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              aria-label="Tìm học viên trong đề"
              placeholder="Tìm tên hoặc mã HV…"
              value={sQuery}
              onChange={(e) => setSQuery(e.target.value)}
              className="h-8 w-44 rounded-lg border border-gold/35 bg-cream px-2.5 text-xs text-ink outline-none focus:border-button"
            />
            <select
              aria-label="Sắp xếp học viên"
              value={sSort}
              onChange={(e) => setSSort(e.target.value as StudentSortOption)}
              className="h-8 rounded-lg border border-gold/35 bg-cream px-2 text-xs text-ink outline-none focus:border-button"
            >
              <option value="accuracy-asc">Yếu → Mạnh</option>
              <option value="accuracy-desc">Mạnh → Yếu</option>
              <option value="score-desc">Điểm cao nhất</option>
              <option value="attempts-desc">Lượt làm nhiều nhất</option>
              <option value="name-asc">Tên A → Z</option>
            </select>
          </div>
        )}
      </div>

      {tab === 'questions' ? (
        data.questions.length === 0 ? (
          <p className="text-xs text-ink-soft">Chưa có câu hỏi nào trong đề này.</p>
        ) : filteredQuestions.length === 0 ? (
          <p className="text-xs text-ink-soft">Không có câu hỏi khớp bộ lọc.</p>
        ) : (
          <div className="max-h-80 overflow-auto rounded-xl border border-gold/25 bg-cream">
            <table className="min-w-full text-left text-xs">
              <thead className="sticky top-0 bg-paper text-[11px] tracking-wide text-ink-soft uppercase">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2">Câu</th>
                  <th className="whitespace-nowrap px-3 py-2">Part</th>
                  <th className="whitespace-nowrap px-3 py-2">Tỷ lệ đúng</th>
                  <th className="whitespace-nowrap px-3 py-2">Bỏ trống</th>
                  <th className="whitespace-nowrap px-3 py-2">Đáp án sai phổ biến</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">TG TB</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {filteredQuestions.map((q) => (
                  <tr key={q.questionId} className="border-t border-gold/20 odd:bg-cream even:bg-paper/60 hover:bg-row-hover! transition-colors">
                    <td className="whitespace-nowrap px-3 py-2 font-semibold">Câu {q.questionNumber}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-ink-soft">{q.partCode.replace('_', ' ')}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className={accuracyTextTone(q.accuracy)}>{q.accuracy !== null ? `${q.accuracy}%` : '—'}</span>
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
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : data.students.length === 0 ? (
        <p className="text-xs text-ink-soft">Chưa có học viên nào nộp đề này.</p>
      ) : filteredStudents.length === 0 ? (
        <p className="text-xs text-ink-soft">Không có học viên khớp bộ lọc.</p>
      ) : (
        <div className="max-h-80 overflow-auto rounded-xl border border-gold/25 bg-cream">
          <table className="min-w-full text-left text-xs">
            <thead className="sticky top-0 bg-paper text-[11px] tracking-wide text-ink-soft uppercase">
              <tr>
                <th className="whitespace-nowrap px-3 py-2">Học viên</th>
                <th className="whitespace-nowrap px-3 py-2">Lượt nộp</th>
                <th className="whitespace-nowrap px-3 py-2">Điểm (Cao / Gần nhất)</th>
                <th className="whitespace-nowrap px-3 py-2">Tỷ lệ đúng</th>
                <th className="whitespace-nowrap px-3 py-2">TG TB</th>
                <th className="whitespace-nowrap px-3 py-2 text-right">Hồ sơ</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {filteredStudents.map((s) => (
                <tr key={s.userId} className="border-t border-gold/20 odd:bg-cream even:bg-paper/60 hover:bg-row-hover! transition-colors">
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className="font-semibold">{s.fullName}</span>
                    {s.studentCode ? <span className="ml-1.5 text-ink-soft">• {s.studentCode}</span> : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-ink-soft">{s.attempts}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-ink-soft">
                    {s.bestScore !== null ? `${s.bestScore} / ${s.latestScore ?? '—'}` : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className={accuracyTextTone(s.accuracy)}>{s.accuracy !== null ? `${s.accuracy}%` : '—'}</span>
                    <span className="ml-1.5 text-ink-soft">({s.correct}/{s.answered})</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-ink-soft">
                    {s.avgSeconds !== null ? `${s.avgSeconds}s` : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <Link to={`/admin/students/${s.userId}`} className={buttonClasses('paper', 'whitespace-nowrap px-2.5 py-1 text-[11px]')}>
                      Hồ sơ
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function PartDetailPanel({ examId, partCode }: { examId: string; partCode: string }) {
  const detail = useExamPartDetail(examId, partCode, true)
  const [tab, setTab] = useState<'questions' | 'students'>('questions')
  const [qQuery, setQQuery] = useState('')
  const [qLevel, setQLevel] = useState<QuestionLevelFilter>('all')
  const [qSort, setQSort] = useState<QuestionSortOption>('accuracy-asc')
  const [sQuery, setSQuery] = useState('')
  const [sSort, setSSort] = useState<StudentSortOption>('accuracy-asc')

  if (detail.isPending) {
    return (
      <div className="mx-2.5 mb-2.5 rounded-xl bg-paper px-4 py-3">
        <InlineLoading size="xs" message="Đang tải phân tích chi tiết…" />
      </div>
    )
  }
  if (detail.isError || !detail.data) {
    return <div className="mx-2.5 mb-2.5 rounded-xl bg-danger-soft px-4 py-3 text-xs text-danger">Không tải được phân tích cho phần này.</div>
  }

  const data = detail.data
  const filteredQuestions = filterAndSortQuestions(data.questions, { query: qQuery, level: qLevel, sort: qSort })
  const filteredStudents = filterAndSortStudents(data.students, { query: sQuery, sort: sSort })

  return (
    <div className="mx-2.5 mb-2.5 rounded-xl border border-gold/25 bg-paper p-3.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs text-ink-soft tabular-nums">
          <span>
            Thời gian TB/câu: <strong className="text-ink">{data.avgSeconds !== null ? `${data.avgSeconds}s` : '—'}</strong>
          </span>
          <span>
            Tỷ lệ bỏ trống: <strong className="text-ink">{data.blankRate !== null ? `${data.blankRate}%` : '—'}</strong>
          </span>
        </div>
        <div className="inline-flex rounded-full bg-paper-2 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('questions')}
            className={cn(
              'rounded-full px-3 py-1 font-semibold transition',
              tab === 'questions' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
            )}
          >
            Câu hỏi sai nhiều ({data.questions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('students')}
            className={cn(
              'rounded-full px-3 py-1 font-semibold transition',
              tab === 'students' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
            )}
          >
            Học viên ({data.students.length})
          </button>
        </div>
      </div>

      {tab === 'questions' ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Tìm số câu"
            placeholder="Tìm số câu (VD: 105)…"
            value={qQuery}
            onChange={(e) => setQQuery(e.target.value)}
            className="h-8 w-40 rounded-lg border border-gold/35 bg-cream px-2.5 text-xs text-ink outline-none focus:border-button"
          />
          <select
            aria-label="Lọc mức độ câu hỏi"
            value={qLevel}
            onChange={(e) => setQLevel(e.target.value as QuestionLevelFilter)}
            className="h-8 rounded-lg border border-gold/35 bg-cream px-2 text-xs text-ink outline-none focus:border-button"
          >
            <option value="all">Mọi mức độ</option>
            <option value="weak">Yếu (&lt; 60%)</option>
            <option value="mid">Trung bình (60–79%)</option>
            <option value="good">Tốt (≥ 80%)</option>
            <option value="hasBlank">Có bỏ trống</option>
          </select>
          <select
            aria-label="Sắp xếp câu hỏi"
            value={qSort}
            onChange={(e) => setQSort(e.target.value as QuestionSortOption)}
            className="h-8 rounded-lg border border-gold/35 bg-cream px-2 text-xs text-ink outline-none focus:border-button"
          >
            <option value="accuracy-asc">Sai nhiều nhất</option>
            <option value="number-asc">Số câu tăng dần</option>
            <option value="number-desc">Số câu giảm dần</option>
            <option value="blank-desc">Bỏ trống nhiều nhất</option>
            <option value="time-desc">TG TB cao nhất</option>
          </select>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            aria-label="Tìm học viên"
            placeholder="Tìm tên hoặc mã HV…"
            value={sQuery}
            onChange={(e) => setSQuery(e.target.value)}
            className="h-8 w-44 rounded-lg border border-gold/35 bg-cream px-2.5 text-xs text-ink outline-none focus:border-button"
          />
          <select
            aria-label="Sắp xếp học viên"
            value={sSort}
            onChange={(e) => setSSort(e.target.value as StudentSortOption)}
            className="h-8 rounded-lg border border-gold/35 bg-cream px-2 text-xs text-ink outline-none focus:border-button"
          >
            <option value="accuracy-asc">Yếu → Mạnh</option>
            <option value="accuracy-desc">Mạnh → Yếu</option>
            <option value="attempts-desc">Lượt làm nhiều nhất</option>
            <option value="name-asc">Tên A → Z</option>
          </select>
        </div>
      )}

      {tab === 'questions' ? (
        data.questions.length === 0 ? (
          <p className="mt-3 text-xs text-ink-soft">Chưa có câu hỏi nào trong phần này.</p>
        ) : filteredQuestions.length === 0 ? (
          <p className="mt-3 text-xs text-ink-soft">Không có câu hỏi khớp bộ lọc.</p>
        ) : (
          <div className="mt-3 max-h-72 overflow-auto rounded-xl border border-gold/25 bg-cream">
            <table className="min-w-full text-left text-xs">
              <thead className="sticky top-0 bg-paper text-[11px] tracking-wide text-ink-soft uppercase">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2">Câu</th>
                  <th className="whitespace-nowrap px-3 py-2">Tỷ lệ đúng</th>
                  <th className="whitespace-nowrap px-3 py-2">Bỏ trống</th>
                  <th className="whitespace-nowrap px-3 py-2">Đáp án sai phổ biến</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">TG TB</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {filteredQuestions.map((q) => (
                  <tr key={q.questionId} className="border-t border-gold/20 odd:bg-cream even:bg-paper/60 hover:bg-row-hover! transition-colors">
                    <td className="whitespace-nowrap px-3 py-2 font-semibold">Câu {q.questionNumber}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className={accuracyTextTone(q.accuracy)}>{q.accuracy !== null ? `${q.accuracy}%` : '—'}</span>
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
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : data.students.length === 0 ? (
        <p className="mt-3 text-xs text-ink-soft">Chưa có học viên nào nộp phần này.</p>
      ) : filteredStudents.length === 0 ? (
        <p className="mt-3 text-xs text-ink-soft">Không có học viên khớp bộ lọc.</p>
      ) : (
        <div className="mt-3 max-h-72 overflow-auto rounded-xl border border-gold/25 bg-cream">
          <table className="min-w-full text-left text-xs">
            <thead className="sticky top-0 bg-paper text-[11px] tracking-wide text-ink-soft uppercase">
              <tr>
                <th className="whitespace-nowrap px-3 py-2">Học viên</th>
                <th className="whitespace-nowrap px-3 py-2">Lượt làm</th>
                <th className="whitespace-nowrap px-3 py-2">Tỷ lệ đúng</th>
                <th className="whitespace-nowrap px-3 py-2">TG TB</th>
                <th className="whitespace-nowrap px-3 py-2 text-right">Hồ sơ</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {filteredStudents.map((s) => (
                <tr key={s.userId} className="border-t border-gold/20 odd:bg-cream even:bg-paper/60 hover:bg-row-hover! transition-colors">
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className="font-semibold">{s.fullName}</span>
                    {s.studentCode ? <span className="ml-1.5 text-ink-soft">• {s.studentCode}</span> : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-ink-soft">{s.attempts}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className={accuracyTextTone(s.accuracy)}>{s.accuracy !== null ? `${s.accuracy}%` : '—'}</span>
                    <span className="ml-1.5 text-ink-soft">({s.correct}/{s.answered})</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-ink-soft">
                    {s.avgSeconds !== null ? `${s.avgSeconds}s` : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <Link to={`/admin/students/${s.userId}`} className={buttonClasses('paper', 'whitespace-nowrap px-2.5 py-1 text-[11px]')}>
                      Hồ sơ
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-paper px-4 py-3">
      <p className="text-xs text-ink-soft">{label}</p>
      <p className="serif mt-1 text-2xl tabular-nums">{value}</p>
    </div>
  )
}

function reasonText(student: InactiveStudentDto, reason: SupportReason) {
  if (reason === 'LOW_ACCURACY') return `Tỉ lệ đúng ${student.accuracy}%`
  if (reason === 'OVERDUE') return `${student.overdueCount} bài đã quá hạn chưa nộp`
  if (student.lastActivityAt) return `${student.daysInactive} ngày không làm bài`
  return 'Đã đăng nhập nhưng chưa làm bài nào'
}

export function InactiveList({ items, total }: { items: InactiveStudentDto[]; total: number }) {
  if (items.length === 0) return <p className="mt-3 rounded-2xl bg-paper p-4 text-sm text-ink-soft">Không có học viên nào cần lưu tâm.</p>
  return (
    <>
      <ul className="mt-4 space-y-2">
        {items.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-paper px-4 py-3">
            <div>
              <p className="font-semibold">{s.fullName}</p>
              <p className="text-xs text-ink-soft">
                {s.studentCode ? `${s.studentCode} • ` : ''}
                {s.reasons.map((reason) => reasonText(s, reason)).join(' • ')}
              </p>
            </div>
            <Link to={`/admin/students/${s.id}`} className={buttonClasses('paper', 'min-h-10 whitespace-nowrap px-3.5 py-2 text-xs')}>Xem hồ sơ</Link>
          </li>
        ))}
      </ul>
      {total > items.length ? <p className="mt-3 text-xs text-ink-soft">Hiển thị {items.length}/{total} học viên.</p> : null}
    </>
  )
}

function Kpi({ label, value, meta }: { label: string; value: string; meta: string }) {
  return (
    <Card className="p-5">
      <p className="text-xs text-ink-soft">{label}</p>
      <p className="serif mt-2 text-4xl tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-ink-soft">{meta}</p>
    </Card>
  )
}
