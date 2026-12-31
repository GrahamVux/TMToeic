import { Button, buttonClasses } from '@/components/ui/Button'
import { FilePick } from '@/components/ui/FilePick'
import { InlineLoading } from '@/components/ui/LoadingScreen'
import { Badge, Input } from '@/components/ui/Primitives'
import { partName, useClearExamAudio, useExamContent, useUploadExamAudio } from '@/features/exams/exams.queries'
import { fold } from '@/features/practice/catalog'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { EXAM_STATUS_LABEL, type ExamContentGroupDto, type ExamStatus, type ExamSummaryDto } from '@toeic/shared'
import { Check, Eye, Headphones, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'

const MAX_AUDIO_BYTES = 80 * 1024 * 1024

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export type DrawerTab = 'preview' | 'audio'

const STATUS_TONE: Record<ExamStatus, 'olive' | 'warn' | 'paper' | 'danger' | 'teal'> = {
  DRAFT: 'paper',
  PROCESSING: 'teal',
  PENDING_REVIEW: 'warn',
  PUBLISHED: 'olive',
  ARCHIVED: 'paper',
  REJECTED: 'danger',
}

export function ExamBankDrawer({
  exam,
  initialTab = 'preview',
  initialPartCode = 'ALL',
  publishing,
  onPublish,
  onClose,
}: {
  exam: ExamSummaryDto
  initialTab?: DrawerTab
  initialPartCode?: string
  publishing: boolean
  onPublish: (id: string) => void
  onClose: () => void
}) {
  const listeningParts = exam.parts.filter((p) => p.skill === 'LISTENING')
  const hasListening = listeningParts.length > 0
  const [tab, setTab] = useState<DrawerTab>(initialTab === 'audio' && hasListening ? 'audio' : 'preview')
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

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={drawerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết đề ${exam.title}`}
        className="flex h-full w-full max-w-2xl flex-col border-l border-gold/40 bg-cream text-ink shadow-[0_24px_64px_rgba(15,23,42,0.28)] focus:outline-none"
      >
        <div className="shrink-0 border-b border-gold/25 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={STATUS_TONE[exam.status]}>{EXAM_STATUS_LABEL[exam.status]}</Badge>
                <span className="text-xs font-semibold text-ink-soft tabular-nums">
                  {exam.code} · {Math.round(exam.durationSeconds / 60)} phút · {exam.totalQuestions} câu
                </span>
              </div>
              <h2 className="serif mt-1.5 text-xl font-bold sm:text-2xl">{exam.title}</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="-mt-1 -mr-1 flex size-10 shrink-0 items-center justify-center rounded-full text-ink-soft transition hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
            >
              <X className="size-4" />
            </button>
          </div>

          {hasListening ? (
            <div className="mt-3 inline-flex rounded-xl border border-gold/30 bg-paper p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'preview'}
                onClick={() => setTab('preview')}
                className={cn(
                  'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  tab === 'preview' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
                )}
              >
                <Eye className="size-3.5" /> Nội dung câu hỏi
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'audio'}
                onClick={() => setTab('audio')}
                className={cn(
                  'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  tab === 'audio' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink',
                )}
              >
                <Headphones className="size-3.5" /> Quản lý File nghe
                {!exam.hasAudio ? <span className="size-2 rounded-full bg-warn" aria-label="Chưa có file nghe" /> : null}
              </button>
            </div>
          ) : null}
        </div>

        <div className="ux-scroll min-h-0 flex-1 overflow-y-auto p-5">
          {tab === 'preview' ? (
            <PreviewTab exam={exam} initialPartCode={initialPartCode} />
          ) : (
            <AudioTab exam={exam} />
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-gold/25 bg-paper px-5 py-3">
          <Button type="button" variant="paper" onClick={onClose}>
            Đóng
          </Button>
          {exam.status === 'PUBLISHED' ? (
            <Link to={`/admin/assignments?examId=${exam.id}`} className={buttonClasses('gold')}>
              Giao bài từ đề này
            </Link>
          ) : (
            <Button type="button" loading={publishing} onClick={() => onPublish(exam.id)}>
              {publishing ? 'Đang xuất bản…' : 'Xuất bản đề'}
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

function PreviewTab({ exam, initialPartCode }: { exam: ExamSummaryDto; initialPartCode: string }) {
  const content = useExamContent(exam.id)
  const [partFilter, setPartFilter] = useState(initialPartCode)
  const [query, setQuery] = useState('')

  const data = content.data
  const groupById = useMemo(() => {
    const map = new Map<string, ExamContentGroupDto>()
    for (const g of data?.groups ?? []) map.set(g.id, g)
    return map
  }, [data?.groups])

  const filteredQuestions = useMemo(() => {
    if (!data) return []
    const needle = fold(query.trim())
    return data.questions.filter((q) => {
      if (partFilter !== 'ALL' && q.partCode !== partFilter) return false
      if (!needle) return true
      const group = q.groupId ? groupById.get(q.groupId) : undefined
      const inPrompt = fold(q.prompt).includes(needle) || String(q.number).includes(needle)
      const inExplain = q.explanation ? fold(q.explanation).includes(needle) : false
      const inOptions = q.options.some((o) => fold(o.text).includes(needle))
      const inPassage = group?.passages.some((p) => fold(p.content).includes(needle)) ?? false
      return inPrompt || inExplain || inOptions || inPassage
    })
  }, [data, groupById, partFilter, query])

  if (content.isPending) return <InlineLoading message="Đang tải câu hỏi & đáp án…" />
  if (content.isError) {
    return (
      <div className="rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm text-danger" role="alert">
        <p>Không tải được nội dung đề.</p>
        <Button type="button" variant="paper" className="mt-3" onClick={() => void content.refetch()}>
          Thử lại
        </Button>
      </div>
    )
  }

  const shownGroups = new Set<string>()

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setPartFilter('ALL')}
            className={cn(
              'min-h-8 rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
              partFilter === 'ALL' ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:text-ink',
            )}
          >
            Tất cả ({data?.questions.length ?? 0})
          </button>
          {exam.parts.map((p) => (
            <button
              key={p.code}
              type="button"
              onClick={() => setPartFilter(p.code)}
              className={cn(
                'min-h-8 rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                partFilter === p.code ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:text-ink',
              )}
            >
              {partName(p.code).split(' — ')[0]} · {p.questionCount}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo số câu, nội dung câu hỏi hoặc lời giải…"
            className="pl-9 text-sm"
          />
        </div>
      </div>

      {filteredQuestions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gold/40 bg-paper p-6 text-center text-sm text-ink-soft">
          Không có câu hỏi nào khớp bộ lọc hiện tại.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredQuestions.map((q) => {
            const group = q.groupId ? groupById.get(q.groupId) : undefined
            const showGroup = group && !shownGroups.has(group.id)
            if (showGroup) shownGroups.add(group.id)

            return (
              <div key={q.id} className="space-y-3">
                {showGroup && group ? (
                  <div className="rounded-xl border border-gold/35 bg-paper-2/60 p-4 space-y-2.5">
                    <p className="text-xs font-bold tracking-wide text-gold-deep uppercase">
                      {partName(group.partCode).split(' — ')[0]} · Nhóm {group.key}
                    </p>
                    {group.instructions ? <p className="text-xs font-medium text-ink-soft">{group.instructions}</p> : null}
                    {group.imageUrl ? (
                      <img src={group.imageUrl} alt={`Hình minh họa nhóm ${group.key}`} className="max-h-64 w-auto rounded-lg border border-ink/10 bg-cream object-contain" />
                    ) : null}
                    {group.passages.map((p) => (
                      <div key={p.label} className="rounded-lg border border-ink/10 bg-cream p-3 text-xs leading-relaxed text-ink">
                        <p className="font-bold text-ink-soft">
                          Đoạn {p.label}
                          {p.title ? ` — ${p.title}` : ''}
                        </p>
                        <p className="mt-1 whitespace-pre-line">{p.content}</p>
                      </div>
                    ))}
                  </div>
                ) : null}

                <article className="rounded-xl border border-gold/30 bg-paper p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wide text-gold-deep uppercase">
                      {partName(q.partCode).split(' — ')[0]} · Câu {q.number}
                    </span>
                  </div>
                  {q.imageUrl ? (
                    <img src={q.imageUrl} alt={`Hình câu ${q.number}`} className="max-h-56 w-auto rounded-lg border border-ink/10 bg-cream object-contain" />
                  ) : null}
                  {q.prompt ? <p className="text-sm font-medium text-ink whitespace-pre-line">{q.prompt}</p> : null}

                  {q.acceptedAnswers && q.acceptedAnswers.length > 0 ? (
                    <div className="rounded-lg border border-olive/35 bg-success-soft px-3 py-2 text-xs font-semibold text-olive">
                      Đáp án chấp nhận: {q.acceptedAnswers.join(' | ')}
                    </div>
                  ) : (
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {q.options.map((opt) => (
                        <div
                          key={opt.key}
                          className={cn(
                            'flex items-start gap-2 rounded-lg border px-3 py-2 text-xs',
                            opt.correct
                              ? 'border-olive/40 bg-success-soft font-semibold text-olive'
                              : 'border-ink/10 bg-cream text-ink',
                          )}
                        >
                          <span className="shrink-0 font-bold">{opt.key}.</span>
                          <span className="min-w-0 flex-1">{opt.text || '—'}</span>
                          {opt.correct ? <Check className="mt-0.5 size-3.5 shrink-0" /> : null}
                        </div>
                      ))}
                    </div>
                  )}

                  {q.explanation ? (
                    <p className="rounded-lg bg-cream px-3 py-2 text-xs text-ink-soft border border-ink/8">
                      <strong className="text-ink">Giải thích:</strong> {q.explanation}
                    </p>
                  ) : null}
                </article>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function AudioTab({ exam }: { exam: ExamSummaryDto }) {
  const upload = useUploadExamAudio()
  const clearAudio = useClearExamAudio()
  const listeningParts = exam.parts.filter((p) => p.skill === 'LISTENING')
  const [targetPart, setTargetPart] = useState('')
  const [statusMessage, setStatusMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const busy = upload.isPending || clearAudio.isPending

  async function onUpload(file: File) {
    setStatusMessage(null)
    if (file.size > MAX_AUDIO_BYTES) {
      setStatusMessage({ tone: 'err', text: 'File nghe quá lớn (tối đa 80MB).' })
      return
    }
    try {
      await upload.mutateAsync({ examId: exam.id, file, partCode: targetPart || undefined })
      setStatusMessage({
        tone: 'ok',
        text: targetPart
          ? `Đã gắn file nghe cho ${partName(targetPart).split(' — ')[0]}.`
          : 'Đã gắn file nghe cho cả phần Listening.',
      })
    } catch (e) {
      setStatusMessage({
        tone: 'err',
        text: e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Không tải được file nghe.',
      })
    }
  }

  async function onDetach(partCode?: string) {
    setStatusMessage(null)
    try {
      await clearAudio.mutateAsync({ examId: exam.id, partCode })
      setStatusMessage({
        tone: 'ok',
        text: partCode ? `Đã gỡ file nghe của ${partName(partCode).split(' — ')[0]}.` : 'Đã gỡ file nghe cả phần Listening.',
      })
    } catch (e) {
      setStatusMessage({
        tone: 'err',
        text: e instanceof ApiError ? e.message : 'Không gỡ được file nghe.',
      })
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-soft">
        Gắn file nghe cho cả phần Listening khi học viên làm đủ các part, hoặc gắn riêng từng Part để giao bài lẻ.
      </p>

      <div className="space-y-2">
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 transition',
            targetPart === '' ? 'border-button bg-button-soft/45' : 'border-gold/30 bg-paper',
          )}
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Cả phần nghe (Full Listening)</p>
            <p className={cn('text-xs', exam.hasFullAudio ? 'font-semibold text-olive' : 'text-ink-soft')}>
              {exam.hasFullAudio ? 'Đã gắn file nghe tổng' : 'Chưa gắn file tổng'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {exam.hasFullAudio ? (
              <Button type="button" variant="ghost" className="px-2.5 py-1 text-xs text-danger" disabled={busy} onClick={() => void onDetach(undefined)}>
                <Trash2 className="size-3.5" /> Gỡ
              </Button>
            ) : null}
            <Button type="button" variant={targetPart === '' ? 'gold' : 'paper'} className="px-3 py-1.5 text-xs" onClick={() => setTargetPart('')}>
              {targetPart === '' ? 'Đang chọn' : 'Chọn để tải'}
            </Button>
          </div>
        </div>

        {listeningParts.map((part) => (
          <div
            key={part.code}
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 transition',
              targetPart === part.code ? 'border-button bg-button-soft/45' : 'border-gold/30 bg-paper',
            )}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{partName(part.code).split(' — ')[0]}</p>
              <p className={cn('text-xs', part.hasAudio ? 'font-semibold text-olive' : 'text-ink-soft')}>
                {part.hasAudio ? 'Đã gắn file nghe riêng' : 'Dùng file chung / Chưa gắn riêng'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {part.hasAudio ? (
                <Button type="button" variant="ghost" className="px-2.5 py-1 text-xs text-danger" disabled={busy} onClick={() => void onDetach(part.code)}>
                  <Trash2 className="size-3.5" /> Gỡ
                </Button>
              ) : null}
              <Button
                type="button"
                variant={targetPart === part.code ? 'gold' : 'paper'}
                className="px-3 py-1.5 text-xs"
                onClick={() => setTargetPart(part.code)}
              >
                {targetPart === part.code ? 'Đang chọn' : 'Chọn để tải'}
              </Button>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-gold/30 bg-paper p-4 space-y-3">
        <p className="text-xs font-semibold text-ink-soft">
          Vị trí tải lên: <strong className="text-ink">{targetPart ? partName(targetPart).split(' — ')[0] : 'Cả phần nghe (Full Listening)'}</strong>
        </p>
        <FilePick
          label={upload.isPending ? 'Đang tải file nghe…' : 'Chọn hoặc kéo thả file nghe (.mp3, .m4a, .wav)'}
          accept="audio/mpeg,audio/mp4,audio/wav,audio/x-m4a,.mp3,.m4a,.wav"
          disabled={busy}
          loading={upload.isPending}
          onFiles={(files) => {
            const file = files[0]
            if (file) void onUpload(file)
          }}
        />
      </div>

      {statusMessage ? (
        <p
          role={statusMessage.tone === 'err' ? 'alert' : 'status'}
          className={cn(
            'rounded-xl border px-3 py-2 text-xs font-semibold',
            statusMessage.tone === 'err'
              ? 'border-danger/25 bg-danger-soft text-danger'
              : 'border-olive/25 bg-success-soft text-olive',
          )}
        >
          {statusMessage.text}
        </p>
      ) : null}
    </div>
  )
}
