import { Button } from '@/components/ui/Button'
import { CalendarDateTimePicker } from '@/components/ui/CalendarDateTimePicker'
import { type CornerNoticeState, flashError, flashNotice } from '@/components/ui/CornerNotice'
import { FilePick } from '@/components/ui/FilePick'
import {
  useAssignment,
  useReopenAssignment,
  useSaveAssignmentToBank,
  useUpdateAssignment,
  useUploadAssignmentAudio,
  useUploadAssignmentImages,
} from '@/features/assignments/assignments.queries'
import { ApiError, apiGetFile } from '@/lib/api'
import type { AssignmentDetailDto, AssignmentDto } from '@toeic/shared'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import {
  extendDueLocalInput,
  formatAssignmentClassLabel,
  formatAssignmentDueLine,
  hasListeningPart,
  isAssignmentMissingAudio,
  toLocalDateTimeInput,
} from './assignment-management'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

type StudentFilter = 'PENDING' | 'COMPLETED' | 'ALL'

function studentScoreText(s: AssignmentDetailDto['students'][number], isGame: boolean): string {
  if (s.status === 'COMPLETED') {
    if (s.correctCount === null) return 'Đã nộp'
    const raw = isGame ? `${s.correctCount}/${s.totalQuestions} điểm` : `${s.correctCount}/${s.totalQuestions} câu`
    return s.totalScore !== null ? `${s.totalScore}/990 · ${raw}` : raw
  }
  if (s.status === 'IN_PROGRESS') return 'Đang làm'
  if (s.status === 'OVERDUE') return 'Quá hạn'
  return 'Chưa làm'
}

export function AssignmentDetailDrawer({
  assignment,
  canManage,
  onClose,
  onRequestCloseAssignment,
  onNotify,
}: {
  assignment: AssignmentDto
  canManage: boolean
  onClose: () => void
  onRequestCloseAssignment: (assignment: AssignmentDto) => void
  onNotify: (notice: CornerNoticeState) => void
}) {
  const detailQuery = useAssignment(assignment.id)
  const updateAssignment = useUpdateAssignment()
  const reopenAssignment = useReopenAssignment()
  const saveToBank = useSaveAssignmentToBank()
  const uploadAudio = useUploadAssignmentAudio()
  const uploadImages = useUploadAssignmentImages()

  const [studentFilter, setStudentFilter] = useState<StudentFilter>('PENDING')
  const [dueInput, setDueInput] = useState(() =>
    assignment.dueAt ? toLocalDateTimeInput(new Date(assignment.dueAt)) : extendDueLocalInput(null, 3),
  )
  const [exporting, setExporting] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)

  const drawerRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const [previousFocus] = useState<HTMLElement | null>(() =>
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  )

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    setDueInput(assignment.dueAt ? toLocalDateTimeInput(new Date(assignment.dueAt)) : extendDueLocalInput(null, 3))
  }, [assignment.id, assignment.dueAt])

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

  const detail = detailQuery.data
  const students = detail?.students ?? []
  const doneList = students.filter((s) => s.status === 'COMPLETED')
  const inProgressCount = students.filter((s) => s.status === 'IN_PROGRESS').length
  const notStartedCount = students.filter((s) => s.status === 'ASSIGNED' || s.status === 'OVERDUE').length
  const pendingList = students.filter((s) => s.status !== 'COMPLETED')
  const visibleStudents =
    studentFilter === 'PENDING' ? pendingList : studentFilter === 'COMPLETED' ? doneList : students

  const classLabel = formatAssignmentClassLabel(assignment)
  const dueLine = formatAssignmentDueLine(assignment)
  const missingAudio = isAssignmentMissingAudio(assignment)
  const hasListening = hasListeningPart(assignment)
  const excelReady = assignment.wholeExam && students.length > 0 && pendingList.length === 0

  async function handleCopyPending() {
    if (pendingList.length === 0) return
    const lines = pendingList.map((s) => `- ${s.fullName}${s.studentCode ? ` (${s.studentCode})` : ''}`).join('\n')
    try {
      await navigator.clipboard.writeText(lines)
      onNotify(flashNotice(`Đã sao chép ${pendingList.length} học viên chưa nộp.`))
    } catch {
      onNotify(flashError('Không sao chép được vào bộ nhớ tạm.'))
    }
  }

  async function handleExportExcel() {
    setExporting(true)
    setSettingsError(null)
    try {
      const file = await apiGetFile(`/assignments/${assignment.id}/report`)
      const url = URL.createObjectURL(file.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.filename
      link.click()
      URL.revokeObjectURL(url)
      onNotify(flashNotice(`Đang tải ${file.filename}`))
    } catch (e) {
      setSettingsError(e instanceof ApiError ? e.message : 'Không tải được báo cáo.')
    } finally {
      setExporting(false)
    }
  }

  async function handleSaveDue() {
    setSettingsError(null)
    if (!dueInput) {
      setSettingsError('Chọn ngày giờ hạn nộp.')
      return
    }
    try {
      await updateAssignment.mutateAsync({
        id: assignment.id,
        input: { dueAt: new Date(dueInput).toISOString() },
      })
      onNotify(flashNotice('Đã cập nhật hạn nộp bài.'))
    } catch (e) {
      setSettingsError(e instanceof ApiError ? e.message : 'Không cập nhật được hạn nộp.')
    }
  }

  async function handleUploadAudio(file: File) {
    setSettingsError(null)
    try {
      await uploadAudio.mutateAsync({ id: assignment.id, file })
      onNotify(flashNotice('Đã gắn file nghe cho bài tập.'))
    } catch (e) {
      setSettingsError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Không tải được file nghe.')
    }
  }

  async function handleUploadImages(files: File[]) {
    setSettingsError(null)
    try {
      await uploadImages.mutateAsync({ id: assignment.id, files })
      onNotify(flashNotice(`Đã thêm ${files.length} ảnh đề.`))
    } catch (e) {
      setSettingsError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Không tải được ảnh đề.')
    }
  }

  async function handleSaveToBank() {
    setSettingsError(null)
    try {
      await saveToBank.mutateAsync(assignment.id)
      onNotify(flashNotice('Đã lưu bài điền từ vào bộ đề.'))
    } catch (e) {
      setSettingsError(e instanceof ApiError ? e.message : 'Không lưu được vào bộ đề.')
    }
  }

  async function handleReopen() {
    setSettingsError(null)
    try {
      await reopenAssignment.mutateAsync(assignment.id)
      onNotify(flashNotice('Đã mở lại bài tập.'))
    } catch (e) {
      setSettingsError(e instanceof ApiError ? e.message : 'Không mở lại được bài tập.')
    }
  }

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
        aria-label={`Chi tiết ${assignment.title}`}
        className="flex h-full w-full max-w-xl flex-col border-l border-gold/40 bg-cream text-ink shadow-[0_24px_64px_rgba(15,23,42,0.28)] focus:outline-none"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gold/25 px-5 py-4">
          <div className="min-w-0">
            <h2 className="serif text-xl font-bold leading-snug">{assignment.title}</h2>
            <p className="mt-1 text-xs text-ink-soft">
              {classLabel} · {assignment.examCode} · {dueLine.text}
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

        <div className="ux-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {detailQuery.isPending ? (
            <p className="text-sm text-ink-soft">Đang tải danh sách học viên…</p>
          ) : detailQuery.error ? (
            <p className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
              Không tải được danh sách bài làm.
            </p>
          ) : (
            <>
              <p className="text-xs text-ink-soft tabular-nums">
                <strong className="text-ink">{doneList.length}</strong> đã nộp ·{' '}
                <strong className="text-ink">{inProgressCount}</strong> đang làm ·{' '}
                <strong className="text-ink">{notStartedCount}</strong> chưa làm
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc học viên">
                  {(
                    [
                      ['PENDING', `Chưa nộp (${pendingList.length})`],
                      ['COMPLETED', `Đã nộp (${doneList.length})`],
                      ['ALL', `Tất cả (${students.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={studentFilter === key}
                      onClick={() => setStudentFilter(key)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 ${
                        studentFilter === key
                          ? 'border-button bg-button text-button-ink'
                          : 'border-ink/15 bg-paper text-ink-soft hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {pendingList.length > 0 ? (
                  <Button type="button" variant="navy" className="h-8 rounded-lg px-2.5 py-1 text-xs" onClick={() => void handleCopyPending()}>
                    Sao chép danh sách chưa nộp
                  </Button>
                ) : null}
              </div>

              <ul className="divide-y divide-gold/25 rounded-xl border border-gold/30 bg-cream">
                {visibleStudents.length === 0 ? (
                  <li className="p-4 text-center text-xs text-ink-soft">Không có học viên nào trong mục này.</li>
                ) : (
                  visibleStudents.map((s) => (
                    <li key={s.studentId} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold text-ink">{s.fullName}</span>
                        {s.studentCode ? <span className="ml-1.5 text-ink-soft">{s.studentCode}</span> : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                        {s.focusLeaveCount ? <span className="font-medium text-warn">Rời tab {s.focusLeaveCount} lần</span> : null}
                        <span className={s.status === 'OVERDUE' ? 'font-medium text-danger' : s.status === 'COMPLETED' ? 'font-semibold text-ink' : 'text-ink-soft'}>
                          {studentScoreText(s, assignment.kind === 'VOCAB_GAME')}
                        </span>
                        {s.attemptId && s.status === 'COMPLETED' ? (
                          <Link to={`/admin/students/${s.studentId}/attempts/${s.attemptId}`} className="font-semibold text-gold-deep hover:underline">
                            Xem bài
                          </Link>
                        ) : null}
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </>
          )}

          {canManage ? (
            <details className="rounded-xl border border-gold/30 bg-paper p-3.5" open={missingAudio}>
              <summary className="cursor-pointer text-xs font-semibold text-ink">Cài đặt hạn nộp &amp; tệp đính kèm</summary>
              <div className="mt-3 space-y-3 border-t border-gold/25 pt-3 text-xs">
                <div className="space-y-2">
                  <label className="block font-medium text-ink" htmlFor="drawer-due-picker">
                    Hạn nộp
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <CalendarDateTimePicker id="drawer-due-picker" value={dueInput} onChange={setDueInput} className="min-w-[13rem] flex-1" />
                    <Button
                      type="button"
                      variant="paper"
                      className="h-9 rounded-lg px-2.5 py-1 text-xs"
                      onClick={() => setDueInput(extendDueLocalInput(dueInput, 1))}
                    >
                      +1 ngày
                    </Button>
                    <Button
                      type="button"
                      variant="paper"
                      className="h-9 rounded-lg px-2.5 py-1 text-xs"
                      onClick={() => setDueInput(extendDueLocalInput(dueInput, 3))}
                    >
                      +3 ngày
                    </Button>
                    <Button
                      type="button"
                      className="h-9 rounded-lg px-3 py-1 text-xs"
                      loading={updateAssignment.isPending}
                      onClick={() => void handleSaveDue()}
                    >
                      Lưu hạn
                    </Button>
                  </div>
                </div>

                {hasListening ? (
                  <div className="space-y-1.5 border-t border-gold/20 pt-2.5">
                    <p className="text-ink-soft">
                      {assignment.hasAudio
                        ? 'Đã gắn file nghe riêng cho bài tập này.'
                        : (assignment.audioReady ?? false)
                          ? 'Đang dùng file nghe từ đề gốc.'
                          : 'Chưa có file nghe cho phần Listening.'}
                    </p>
                    <FilePick
                      label={uploadAudio.isPending ? 'Đang tải file nghe…' : assignment.hasAudio ? 'Đổi file nghe' : 'Gắn file nghe'}
                      accept="audio/mpeg,audio/mp4,audio/wav,audio/x-m4a,.mp3,.m4a,.wav"
                      disabled={uploadAudio.isPending || uploadImages.isPending}
                      loading={uploadAudio.isPending}
                      onFiles={(files) => {
                        const file = files[0]
                        if (file) void handleUploadAudio(file)
                      }}
                    />
                  </div>
                ) : null}

                {assignment.kind !== 'VOCAB_GAME' ? (
                  <div className="space-y-1.5 border-t border-gold/20 pt-2.5">
                    <p className="text-ink-soft">Ảnh đề đính kèm: {assignment.imageCount} ảnh</p>
                    <FilePick
                      label={uploadImages.isPending ? 'Đang tải ảnh…' : 'Thêm ảnh'}
                      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                      multiple
                      disabled={uploadAudio.isPending || uploadImages.isPending}
                      loading={uploadImages.isPending}
                      onFiles={(files) => {
                        if (files.length) void handleUploadImages(files)
                      }}
                    />
                  </div>
                ) : null}

                {assignment.fillBlank && !assignment.inBank ? (
                  <div className="border-t border-gold/20 pt-2.5">
                    <Button
                      type="button"
                      variant="navy"
                      className="h-9 rounded-lg px-3 py-1 text-xs"
                      loading={saveToBank.isPending}
                      onClick={() => void handleSaveToBank()}
                    >
                      Lưu vào bộ đề
                    </Button>
                  </div>
                ) : null}
              </div>
            </details>
          ) : null}

          {settingsError ? (
            <p className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger" role="alert">
              {settingsError}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-gold/25 bg-paper px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {assignment.wholeExam ? (
              <Button
                type="button"
                className="rounded-lg px-3 py-1.5 text-xs"
                disabled={!excelReady || exporting}
                loading={exporting}
                onClick={() => void handleExportExcel()}
              >
                {exporting ? 'Đang xuất…' : excelReady ? 'Xuất Excel' : `Còn ${pendingList.length} học viên chưa nộp`}
              </Button>
            ) : null}
            {canManage && assignment.status === 'PUBLISHED' ? (
              <Button
                type="button"
                variant="navy"
                className="rounded-lg px-3 py-1.5 text-xs"
                onClick={() => onRequestCloseAssignment(assignment)}
              >
                Đóng bài
              </Button>
            ) : null}
            {canManage && assignment.status === 'CLOSED' ? (
              <Button
                type="button"
                variant="navy"
                className="rounded-lg px-3 py-1.5 text-xs"
                loading={reopenAssignment.isPending}
                onClick={() => void handleReopen()}
              >
                Mở lại
              </Button>
            ) : null}
          </div>
          <Button type="button" variant="paper" className="rounded-lg px-3 py-1.5 text-xs" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
