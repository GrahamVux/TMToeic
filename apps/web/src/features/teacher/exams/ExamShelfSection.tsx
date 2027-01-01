import { Button, buttonClasses } from '@/components/ui/Button'
import { CornerNotice, flashError, flashNotice, type CornerNoticeState } from '@/components/ui/CornerNotice'
import { InlineLoading } from '@/components/ui/LoadingScreen'
import { Modal } from '@/components/ui/Modal'
import { Badge, Card, Input } from '@/components/ui/Primitives'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { useArchiveExam, useDeleteExam, useExams, usePublishExam } from '@/features/exams/exams.queries'
import { examKind, kindBadge } from '@/features/practice/catalog'
import { buildPageItems } from '@/features/teacher/users/pagination'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { ERROR_CODES, EXAM_STATUS_LABEL, type ExamStatus, type ExamSummaryDto } from '@toeic/shared'
import { AlertTriangle, Archive, ChevronLeft, ChevronRight, Eye, Folder, Headphones, LayoutGrid, List, MoreHorizontal, Search, Send, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ExamBankDrawer, type DrawerTab } from './ExamBankDrawer'
import {
  buildExamShelves,
  examShelfBrand,
  filterBankExams,
  MATRIX_PARTS,
  paginateBankExams,
  type ExamShelfKey,
  type ExamSkillFilter,
} from './exam-bank-catalog'

const STATUS_TONE: Record<ExamStatus, 'olive' | 'warn' | 'paper' | 'danger' | 'teal'> = {
  DRAFT: 'paper',
  PROCESSING: 'teal',
  PENDING_REVIEW: 'warn',
  PUBLISHED: 'olive',
  ARCHIVED: 'paper',
  REJECTED: 'danger',
}

type DrawerState = {
  examId: string
  tab: DrawerTab
  partCode: string
}

export function ExamShelfSection() {
  const exams = useExams()
  const publish = usePublishExam()
  const archive = useArchiveExam()
  const remove = useDeleteExam()

  const [shelf, setShelf] = useState<ExamShelfKey>('ALL')
  const [skill, setSkill] = useState<ExamSkillFilter>('ALL')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [page, setPage] = useState(1)
  const [jumpInput, setJumpInput] = useState('')
  const [actingId, setActingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ExamSummaryDto | null>(null)
  const [drawer, setDrawer] = useState<DrawerState | null>(null)
  const [notice, setNotice] = useState<CornerNoticeState | null>(null)

  const bank = useMemo(() => exams.data ?? [], [exams.data])
  const shelves = useMemo(() => buildExamShelves(bank), [bank])
  const activeShelf = shelves.some((s) => s.key === shelf) ? shelf : 'ALL'
  const visible = useMemo(() => filterBankExams(bank, { shelf: activeShelf, skill, query }), [bank, activeShelf, skill, query])
  const paged = useMemo(() => paginateBankExams(visible, page), [visible, page])
  const drawerExam = drawer ? (bank.find((e) => e.id === drawer.examId) ?? null) : null

  function submitPageJump(e: FormEvent) {
    e.preventDefault()
    const parsed = Number.parseInt(jumpInput.trim(), 10)
    if (!Number.isFinite(parsed)) return
    setPage(Math.min(paged.totalPages, Math.max(1, parsed)))
    setJumpInput('')
  }

  const error = publish.error ?? archive.error
  const problems = error instanceof ApiError ? ((error.details as { problems?: string[] } | undefined)?.problems ?? []) : []

  if (exams.error) return <QueryErrorRedirect error={exams.error} />

  function handlePublish(id: string) {
    setActingId(id)
    void publish.mutateAsync(id).then(
      (updated) => setNotice(flashNotice(`Đã xuất bản đề “${updated.title}”.`)),
      () => undefined,
    ).finally(() => setActingId(null))
  }

  function handleArchive(id: string) {
    setActingId(id)
    void archive.mutateAsync(id).then(
      (updated) => setNotice(flashNotice(`Đã lưu trữ đề “${updated.title}”.`)),
      () => undefined,
    ).finally(() => setActingId(null))
  }

  const hasActiveFilter = activeShelf !== 'ALL' || skill !== 'ALL' || query.trim().length > 0

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="serif text-2xl sm:text-3xl">Kho đề &amp; Kệ sách chuyên đề ({bank.length})</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Phân loại theo bộ sách và ma trận Part 1–7. Bấm vào từng ô Part để giao nhanh hoặc mở ngăn kéo để xem đề và gắn file nghe.
          </p>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-danger/25 bg-danger-soft p-3 text-sm text-danger" role="alert">
          <p>{error instanceof ApiError && error.code === ERROR_CODES.EXAM_NOT_READY ? 'Đề chưa sẵn sàng để xuất bản.' : 'Thao tác thất bại.'}</p>
          {problems.length > 0 ? (
            <ul className="mt-1 list-disc pl-5">
              {problems.slice(0, 8).map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {exams.isPending ? (
        <div className="space-y-3">
          <InlineLoading size="xs" message="Đang tải kho đề…" />
          <div className="grid gap-4 animate-pulse sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Đang tải kho đề">
            <div className="h-52 rounded-2xl bg-paper-2" />
            <div className="h-52 rounded-2xl bg-paper-2" />
            <div className="h-52 rounded-2xl bg-paper-2" />
          </div>
        </div>
      ) : null}

      {!exams.isPending && bank.length === 0 ? (
        <Card className="p-6 text-center text-sm text-ink-soft">
          Chưa có đề nào trong ngân hàng. Hãy import hoặc soạn nhanh ở phía trên.
        </Card>
      ) : null}

      {!exams.isPending && bank.length > 0 ? (
        <>
          {/* Series Shelves */}
          <div className="ux-scroll flex items-center gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Kệ sách chuyên đề">
            {shelves.map((item) => {
              const active = activeShelf === item.key
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setShelf(item.key)
                    setPage(1)
                  }}
                  className={cn(
                    'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                    active
                      ? 'bg-button text-button-ink shadow-sm'
                      : 'border border-gold/35 bg-cream text-ink-soft hover:border-button/50 hover:text-ink',
                  )}
                >
                  {item.key === 'ATTENTION' ? (
                    <AlertTriangle className={cn('size-3.5', active ? 'text-button-ink' : 'text-warn')} />
                  ) : item.key === 'ARCHIVED' ? (
                    <Archive className="size-3.5" />
                  ) : item.key !== 'ALL' ? (
                    <Folder className="size-3.5" />
                  ) : null}
                  <span>{item.label}</span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums',
                      active ? 'bg-white/20 text-button-ink' : 'bg-paper-2 text-ink-soft',
                    )}
                  >
                    {item.count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Search, Skill Filter & View Mode */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-gold/35 bg-cream p-1">
              {(
                [
                  ['ALL', 'Tất cả'],
                  ['FULL', 'Bộ đề Full'],
                  ['LISTENING', 'Listening'],
                  ['READING', 'Reading'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={skill === val}
                  onClick={() => {
                    setSkill(val)
                    setPage(1)
                  }}
                  className={cn(
                    'min-h-8 rounded-lg px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                    skill === val ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-1 items-center justify-end gap-2 sm:max-w-md">
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
                <Input
                  type="search"
                  aria-label="Tìm đề trong kho"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setPage(1)
                  }}
                  placeholder="Tìm mã đề, tên đề hoặc Part…"
                  className="pl-9 pr-9 text-sm [&::-webkit-search-cancel-button]:hidden"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Xóa từ khóa tìm kiếm"
                    onClick={() => {
                      setQuery('')
                      setPage(1)
                    }}
                    className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-ink-soft transition hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="inline-flex shrink-0 rounded-xl border border-gold/35 bg-cream p-1" role="group" aria-label="Chế độ hiển thị">
                <button
                  type="button"
                  aria-pressed={view === 'grid'}
                  aria-label="Hiển thị dạng lưới"
                  onClick={() => setView('grid')}
                  className={cn(
                    'flex size-8 items-center justify-center rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                    view === 'grid' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
                  )}
                >
                  <LayoutGrid className="size-4" />
                </button>
                <button
                  type="button"
                  aria-pressed={view === 'list'}
                  aria-label="Hiển thị dạng danh sách"
                  onClick={() => setView('list')}
                  className={cn(
                    'flex size-8 items-center justify-center rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                    view === 'list' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
                  )}
                >
                  <List className="size-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Empty Filter State */}
          {visible.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm text-ink-soft">Không tìm thấy đề nào khớp với bộ lọc hoặc từ khóa đang chọn.</p>
              {hasActiveFilter ? (
                <Button
                  type="button"
                  variant="paper"
                  className="mt-3"
                  onClick={() => {
                    setShelf('ALL')
                    setSkill('ALL')
                    setQuery('')
                    setPage(1)
                  }}
                >
                  Đặt lại bộ lọc
                </Button>
              ) : null}
            </Card>
          ) : (
            <>
              <div className={cn(view === 'grid' ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'grid gap-3')}>
                {paged.items.map((exam) => (
                  <ExamShelfCard
                    key={exam.id}
                    exam={exam}
                    view={view}
                    busy={actingId === exam.id && (publish.isPending || archive.isPending)}
                    onOpenDrawer={(tab, partCode = 'ALL') => setDrawer({ examId: exam.id, tab, partCode })}
                    onPublish={() => handlePublish(exam.id)}
                    onArchive={() => handleArchive(exam.id)}
                    onRequestDelete={() => setPendingDelete(exam)}
                  />
                ))}
              </div>

              <nav
                aria-label="Phân trang kho đề"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/30 bg-cream px-4 py-3 text-sm text-ink-soft"
              >
                <span className="whitespace-nowrap tabular-nums">
                  Hiển thị {paged.from}–{paged.to} / {paged.total} đề
                </span>
                {paged.totalPages > 1 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Trang trước"
                        disabled={paged.page <= 1}
                        onClick={() => setPage(Math.max(1, paged.page - 1))}
                        className="grid size-9 place-items-center rounded-full bg-paper-2 text-ink-soft transition hover:bg-button-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:pointer-events-none disabled:opacity-40"
                      >
                        <ChevronLeft className="size-4" />
                      </button>
                      {buildPageItems(paged.page, paged.totalPages).map((item, idx) =>
                        item === 'ellipsis' ? (
                          <span key={`ellipsis-${idx}`} className="px-1.5 text-xs select-none" aria-hidden="true">
                            …
                          </span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            aria-current={item === paged.page ? 'page' : undefined}
                            onClick={() => setPage(item)}
                            className={cn(
                              'grid size-9 place-items-center rounded-full text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                              item === paged.page ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft hover:text-ink',
                            )}
                          >
                            {item}
                          </button>
                        ),
                      )}
                      <button
                        type="button"
                        aria-label="Trang sau"
                        disabled={paged.page >= paged.totalPages}
                        onClick={() => setPage(Math.min(paged.totalPages, paged.page + 1))}
                        className="grid size-9 place-items-center rounded-full bg-paper-2 text-ink-soft transition hover:bg-button-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:pointer-events-none disabled:opacity-40"
                      >
                        <ChevronRight className="size-4" />
                      </button>
                    </div>
                    {paged.totalPages > 5 ? (
                      <form onSubmit={submitPageJump} className="flex items-center gap-1.5">
                        <label htmlFor="exam-bank-page-jump" className="text-xs whitespace-nowrap">
                          Trang
                        </label>
                        <input
                          id="exam-bank-page-jump"
                          type="number"
                          min={1}
                          max={paged.totalPages}
                          inputMode="numeric"
                          placeholder={String(paged.page)}
                          value={jumpInput}
                          onChange={(e) => setJumpInput(e.target.value)}
                          className="h-9 w-16 rounded-lg border border-gold/40 bg-cream px-2 text-center text-xs text-ink tabular-nums outline-none focus:border-button focus:ring-2 focus:ring-button/40"
                        />
                        <Button type="submit" variant="paper" className="h-9 px-2.5 py-1 text-xs">
                          Đi
                        </Button>
                      </form>
                    ) : null}
                  </div>
                ) : null}
              </nav>
            </>
          )}
        </>
      ) : null}

      <CornerNotice notice={notice} />

      {drawerExam ? (
        <ExamBankDrawer
          exam={drawerExam}
          initialTab={drawer?.tab ?? 'preview'}
          initialPartCode={drawer?.partCode ?? 'ALL'}
          publishing={actingId === drawerExam.id && publish.isPending}
          onPublish={handlePublish}
          onClose={() => setDrawer(null)}
        />
      ) : null}

      {pendingDelete ? (
        <Modal title="Xóa hẳn đề này?" dismissible={!remove.isPending} onClose={() => (remove.isPending ? undefined : setPendingDelete(null))}>
          <p className="text-sm text-ink-soft">
            Đề <span className="font-semibold text-ink">{pendingDelete.title}</span> sẽ biến khỏi hệ thống, cùng bài đã giao từ đề này và kết quả làm bài của học sinh. Không khôi phục được.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="paper" disabled={remove.isPending} onClick={() => setPendingDelete(null)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => {
                const target = pendingDelete
                void remove.mutateAsync(target.id).then(
                  () => {
                    setPendingDelete(null)
                    setNotice(flashNotice(`Đã xóa đề “${target.title}”.`))
                  },
                  (e: unknown) => {
                    setPendingDelete(null)
                    setNotice(flashError(e instanceof ApiError ? e.message : 'Không xóa được đề.'))
                  },
                )
              }}
            >
              {remove.isPending ? 'Đang xóa…' : 'Xóa hẳn'}
            </Button>
          </div>
        </Modal>
      ) : null}
    </section>
  )
}

function ExamShelfCard({
  exam,
  view,
  busy,
  onOpenDrawer,
  onPublish,
  onArchive,
  onRequestDelete,
}: {
  exam: ExamSummaryDto
  view: 'grid' | 'list'
  busy: boolean
  onOpenDrawer: (tab: DrawerTab, partCode?: string) => void
  onPublish: () => void
  onArchive: () => void
  onRequestDelete: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const hasListening = exam.parts.some((p) => p.skill === 'LISTENING')
  const isPublished = exam.status === 'PUBLISHED'
  const canPublish = exam.status === 'DRAFT' || exam.status === 'PENDING_REVIEW' || exam.status === 'REJECTED' || exam.status === 'ARCHIVED'
  const brand = examShelfBrand(exam)
  const kind = examKind(exam.parts)
  const partMap = new Map(exam.parts.map((p) => [p.code, p]))
  const isFillOnly = exam.parts.length > 0 && exam.parts.every((p) => p.code === 'FILL_1')

  return (
    <Card className={cn('flex flex-col justify-between p-5', view === 'list' && 'gap-3 lg:flex-row lg:items-center')}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold tracking-wide text-gold-deep">{exam.code}</span>
            <span className="rounded-full bg-paper-2 px-2 py-0.5 text-[11px] font-semibold text-ink-soft">{kindBadge(kind)}</span>
          </div>
          <Badge tone={STATUS_TONE[exam.status]}>{EXAM_STATUS_LABEL[exam.status]}</Badge>
        </div>

        <h3 className="mt-2 font-semibold leading-snug text-ink">{exam.title}</h3>
        <p className="mt-1 text-xs text-ink-soft tabular-nums">
          {Math.round(exam.durationSeconds / 60)} phút · {exam.totalQuestions} câu · {brand.label}
        </p>

        {/* P1–P7 Matrix */}
        {isFillOnly ? (
          <div className="mt-3">
            <span className="inline-flex rounded-lg bg-button px-3 py-1 text-xs font-bold text-button-ink">
              Điền từ · {exam.totalQuestions} câu
            </span>
          </div>
        ) : (
          <div className="mt-3 flex items-center gap-1" aria-label="Cấu trúc các Part của đề">
            {MATRIX_PARTS.map((mp, idx) => {
              const hit = partMap.get(mp.code)
              const divider = idx === 4 ? <span key={`div-${mp.code}`} aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-gold/50" /> : null
              if (!hit) {
                return (
                  <span key={mp.code} className="contents">
                    {divider}
                    <span
                      title={`${mp.short}: Không có`}
                      className="flex-1 rounded-lg bg-paper-2 py-1 text-center text-xs font-bold text-ink-soft/40"
                    >
                      {mp.short}
                    </span>
                  </span>
                )
              }
              if (isPublished) {
                return (
                  <span key={mp.code} className="contents">
                    {divider}
                    <Link
                      to={`/admin/assignments?examId=${exam.id}&parts=${mp.code}`}
                      title={`Giao nhanh ${mp.short} (${hit.questionCount} câu)`}
                      className="flex-1 rounded-lg bg-button py-1 text-center text-xs font-bold text-button-ink transition hover:bg-button-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                    >
                      {mp.short}
                    </Link>
                  </span>
                )
              }
              return (
                <span key={mp.code} className="contents">
                  {divider}
                  <button
                    type="button"
                    title={`Xem câu hỏi ${mp.short} (${hit.questionCount} câu)`}
                    onClick={() => onOpenDrawer('preview', mp.code)}
                    className="flex-1 rounded-lg bg-button py-1 text-center text-xs font-bold text-button-ink transition hover:bg-button-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                  >
                    {mp.short}
                  </button>
                </span>
              )
            })}
          </div>
        )}

        {/* Audio status */}
        <div className="mt-3">
          {hasListening ? (
            exam.hasAudio ? (
              <button
                type="button"
                onClick={() => onOpenDrawer('audio')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-olive hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
              >
                <Headphones className="size-3.5" /> Đã gắn file nghe
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenDrawer('audio')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-warn/30 bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
              >
                <AlertTriangle className="size-3.5" /> Chưa có file nghe · Bấm để gắn
              </button>
            )
          ) : (
            <p className="text-xs text-ink-soft">Đề Reading</p>
          )}
        </div>
      </div>

      {/* Action Bar */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2',
          view === 'grid' ? 'mt-4 border-t border-ink/8 pt-3' : 'shrink-0 border-t border-ink/8 pt-3 lg:border-t-0 lg:pt-0',
        )}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenDrawer('preview')}
            aria-label={`Xem đề ${exam.title}`}
            title="Xem câu hỏi & đáp án"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-paper-2 px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-button-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
          >
            <Eye className="size-3.5" /> Xem đề
          </button>

          {hasListening ? (
            <button
              type="button"
              onClick={() => onOpenDrawer('audio')}
              aria-label={`Quản lý file nghe ${exam.title}`}
              title="Quản lý File nghe"
              className="inline-flex size-9 items-center justify-center rounded-full bg-button-soft text-gold-deep transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
            >
              <Headphones className="size-4" />
            </button>
          ) : null}

          <div ref={menuRef} className="relative">
            <button
              type="button"
              aria-label="Thao tác khác"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="inline-flex size-9 items-center justify-center rounded-full bg-paper-2 text-ink-soft transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
            >
              <MoreHorizontal className="size-4" />
            </button>

            {menuOpen ? (
              <div className="absolute bottom-full left-0 z-30 mb-1.5 w-44 rounded-2xl border border-gold/40 bg-cream p-1.5 shadow-[0_14px_36px_rgba(15,23,42,0.18)]">
                {isPublished ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setMenuOpen(false)
                      onArchive()
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink transition hover:bg-paper disabled:opacity-50"
                  >
                    <Archive className="size-3.5" /> Lưu trữ đề
                  </button>
                ) : null}
                {canPublish ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setMenuOpen(false)
                      onPublish()
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-olive transition hover:bg-paper disabled:opacity-50"
                  >
                    Xuất bản đề
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    onRequestDelete()
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-danger transition hover:bg-danger-soft"
                >
                  <Trash2 className="size-3.5" /> Xóa hẳn đề…
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {isPublished ? (
          <Link to={`/admin/assignments?examId=${exam.id}`} className={buttonClasses('gold', 'px-3.5 py-1.5 text-xs')}>
            <Send className="size-3.5" /> Giao bài
          </Link>
        ) : (
          <Button type="button" loading={busy} className="px-3.5 py-1.5 text-xs" onClick={onPublish}>
            {busy ? 'Đang xuất bản…' : 'Xuất bản'}
          </Button>
        )}
      </div>
    </Card>
  )
}
