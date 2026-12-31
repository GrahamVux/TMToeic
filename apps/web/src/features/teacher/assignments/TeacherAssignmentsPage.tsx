import { useAuth } from '@/app/AuthContext'
import { Button } from '@/components/ui/Button'
import { CalendarDateTimePicker } from '@/components/ui/CalendarDateTimePicker'
import { CornerNotice, flashError, flashNotice, type CornerNoticeState } from '@/components/ui/CornerNotice'
import { FilePick } from '@/components/ui/FilePick'
import { Modal } from '@/components/ui/Modal'
import { Badge, Card, Input } from '@/components/ui/Primitives'
import { SelectMenu } from '@/components/ui/SelectMenu'
import {
  useAssignments,
  useCloseAssignment,
  useCreateAssignment,
  useDeleteAssignment,
  useReopenAssignment,
  useSaveAssignmentToBank,
  useUpdateAssignment,
  useUploadAssignmentAudio,
  useUploadAssignmentImages,
} from '@/features/assignments/assignments.queries'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { partName, useExams } from '@/features/exams/exams.queries'
import { buildPageItems } from '@/features/teacher/users/pagination'
import { useClasses } from '@/features/teacher/users/users.queries'
import { ApiError, apiGetFile } from '@/lib/api'
import type { AssignmentDto, ExamSummaryDto } from '@toeic/shared'
import { MoreHorizontal, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AssignmentDetailDrawer } from './AssignmentDetailDrawer'
import { AssignmentRecipientsPicker } from './AssignmentRecipientsPicker'
import {
  toRecipientPayload,
  validateRecipients,
  type AssignmentRecipientsValue,
} from './assignment-recipients'
import {
  filterAssignableExams,
  getPartFilterOptions,
  getSkillFilterOptions,
  reconcilePartFilter,
  type AssignmentPartFilter,
  type AssignmentSkillFilter,
} from './assignment-exam-filter'
import {
  ASSIGNMENT_PAGE_SIZE,
  buildAssignmentStatusTabs,
  extendDueLocalInput,
  filterAndSortAssignments,
  formatAssignmentClassLabel,
  formatAssignmentDueLine,
  formatAssignmentScopeText,
  getAssignmentCardBadge,
  hasListeningPart,
  isAssignmentFullySubmitted,
  toLocalDateTimeInput,
  type AssignmentDueFilter,
  type AssignmentSkillScopeFilter,
  type AssignmentSortOption,
  type AssignmentStatusTab,
  type AssignmentTypeFilter,
} from './assignment-management'
import { FillAssignForm } from './FillAssignForm'
import { VocabGameAssignForm } from './VocabGameAssignForm'

export function TeacherAssignmentsPage() {
  const { user } = useAuth()
  const canManage = user?.role === 'ADMIN' || !!user?.permissions.manageAssignments
  const exams = useExams(canManage)
  const assignments = useAssignments()
  const classesQuery = useClasses()
  const create = useCreateAssignment()
  const uploadAudio = useUploadAssignmentAudio()
  const uploadImages = useUploadAssignmentImages()
  const closeAssignment = useCloseAssignment()
  const reopenAssignment = useReopenAssignment()
  const updateAssignment = useUpdateAssignment()
  const deleteAssignment = useDeleteAssignment()
  const saveToBank = useSaveAssignmentToBank()
  const [params] = useSearchParams()

  const initialExamParam = params.get('examId')
  const [composerOpen, setComposerOpen] = useState(Boolean(initialExamParam))
  const [composer, setComposer] = useState<'bank' | 'fill' | 'game'>('bank')

  const published = (exams.data ?? []).filter((e) => e.status === 'PUBLISHED')
  const [examId, setExamId] = useState(initialExamParam ?? '')
  const [partCodes, setPartCodes] = useState<string[]>(params.get('parts')?.split(',').filter(Boolean) ?? [])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [minutes, setMinutes] = useState(20)
  const [dueAt, setDueAt] = useState(() => toLocalDateTimeInput(new Date(Date.now() + 3 * 86_400_000)))
  const [recipients, setRecipients] = useState<AssignmentRecipientsValue>({ mode: 'classes', classIds: [], studentIds: [] })
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [imageFiles, setImageFiles] = useState<File[]>([])
  const [formError, setFormError] = useState<string | null>(null)
  const [examQuery, setExamQuery] = useState('')
  const [skillFilter, setSkillFilter] = useState<AssignmentSkillFilter>('ALL')
  const [partFilter, setPartFilter] = useState<AssignmentPartFilter>('ALL')

  // Management filters & pagination state
  const [tab, setTab] = useState<AssignmentStatusTab>('ALL')
  const [query, setQuery] = useState('')
  const [classFilter, setClassFilter] = useState('ALL')
  const [typeFilter, setTypeFilter] = useState<AssignmentTypeFilter>('ALL')
  const [skillScopeFilter, setSkillScopeFilter] = useState<AssignmentSkillScopeFilter>('ALL')
  const [dueFilter, setDueFilter] = useState<AssignmentDueFilter>('ALL')
  const [sort, setSort] = useState<AssignmentSortOption>('newest')
  const [page, setPage] = useState(1)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const [drawerId, setDrawerId] = useState<string | null>(null)
  const [confirmClose, setConfirmClose] = useState<AssignmentDto | null>(null)
  const [closeError, setCloseError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AssignmentDto | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [notice, setNotice] = useState<CornerNoticeState | null>(null)
  const gridAnchorRef = useRef<HTMLElement>(null)

  const exam = published.find((e) => e.id === examId) ?? null
  const skillOptions = getSkillFilterOptions()
  const partOptions = getPartFilterOptions(published, skillFilter)
  const activePartFilter = reconcilePartFilter(published, skillFilter, partFilter)
  const filteredExams = filterAssignableExams(published, {
    query: examQuery,
    skill: skillFilter,
    partCode: activePartFilter,
  })
  const hasActiveExamFilter = examQuery.trim().length > 0 || skillFilter !== 'ALL' || activePartFilter !== 'ALL'

  useEffect(() => {
    const fromQuery = params.get('examId')
    if (fromQuery) {
      setExamId(fromQuery)
      setComposerOpen(true)
      setComposer('bank')
    }
    const parts = params.get('parts')
    if (parts) setPartCodes(parts.split(',').filter(Boolean))
  }, [params])

  useEffect(() => {
    if (!exam) return
    setPartCodes((prev) => prev.filter((c) => exam.parts.some((p) => p.code === c)))
  }, [exam])

  const allAssignments = useMemo(() => assignments.data ?? [], [assignments.data])
  const statusTabs = useMemo(() => buildAssignmentStatusTabs(allAssignments), [allAssignments])
  const filteredAssignments = useMemo(
    () =>
      filterAndSortAssignments(allAssignments, {
        tab,
        query,
        classId: classFilter,
        type: typeFilter,
        skill: skillScopeFilter,
        due: dueFilter,
        sort,
      }),
    [allAssignments, tab, query, classFilter, typeFilter, skillScopeFilter, dueFilter, sort],
  )

  const totalAssignments = filteredAssignments.length
  const totalPages = Math.max(1, Math.ceil(totalAssignments / ASSIGNMENT_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)

  const startIdx = (safePage - 1) * ASSIGNMENT_PAGE_SIZE
  const pageItems = filteredAssignments.slice(startIdx, startIdx + ASSIGNMENT_PAGE_SIZE)
  const drawerAssignment = drawerId ? (allAssignments.find((a) => a.id === drawerId) ?? null) : null

  const classOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const room of classesQuery.data ?? []) {
      if (!room.closedAt) map.set(room.id, room.name)
    }
    for (const a of allAssignments) {
      for (const c of a.classes ?? []) map.set(c.id, c.name)
    }
    return [
      { value: 'ALL', label: 'Tất cả lớp' },
      ...[...map.entries()]
        .sort((a, b) => a[1].localeCompare(b[1], 'vi'))
        .map(([id, name]) => ({ value: id, label: name })),
    ]
  }, [classesQuery.data, allAssignments])

  const activeChips = useMemo(() => {
    const list: Array<{ key: 'query' | 'classFilter' | 'typeFilter' | 'skillScopeFilter' | 'dueFilter'; label: string }> = []
    if (query.trim()) list.push({ key: 'query', label: `Từ khóa: ${query.trim()}` })
    if (classFilter !== 'ALL') {
      const name = classOptions.find((c) => c.value === classFilter)?.label ?? classFilter
      list.push({ key: 'classFilter', label: `Lớp: ${name}` })
    }
    if (typeFilter !== 'ALL') {
      const map: Record<Exclude<AssignmentTypeFilter, 'ALL'>, string> = {
        WHOLE: 'Cả bộ đề',
        PART: 'Luyện Part',
        FILL: 'Điền từ',
        VOCAB_GAME: 'Trò chơi từ vựng',
      }
      list.push({ key: 'typeFilter', label: `Loại: ${map[typeFilter]}` })
    }
    if (skillScopeFilter !== 'ALL') {
      list.push({ key: 'skillScopeFilter', label: `Kỹ năng: ${skillScopeFilter === 'LISTENING' ? 'Listening' : 'Reading'}` })
    }
    if (dueFilter !== 'ALL') {
      const map: Record<Exclude<AssignmentDueFilter, 'ALL'>, string> = { TODAY: 'Hạn hôm nay', NEXT_7: '7 ngày tới', OVERDUE: 'Đã quá hạn' }
      list.push({ key: 'dueFilter', label: `Hạn: ${map[dueFilter]}` })
    }
    return list
  }, [query, classFilter, classOptions, typeFilter, skillScopeFilter, dueFilter])

  const activeSelectCount = [classFilter, typeFilter, skillScopeFilter, dueFilter].filter((v) => v !== 'ALL').length

  function resetAllFilters() {
    setQuery('')
    setClassFilter('ALL')
    setTypeFilter('ALL')
    setSkillScopeFilter('ALL')
    setDueFilter('ALL')
    setPage(1)
  }

  function clearOneChip(key: 'query' | 'classFilter' | 'typeFilter' | 'skillScopeFilter' | 'dueFilter') {
    if (key === 'query') setQuery('')
    else if (key === 'classFilter') setClassFilter('ALL')
    else if (key === 'typeFilter') setTypeFilter('ALL')
    else if (key === 'skillScopeFilter') setSkillScopeFilter('ALL')
    else if (key === 'dueFilter') setDueFilter('ALL')
    setPage(1)
  }

  function goToPage(nextPage: number) {
    setPage(nextPage)
    gridAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function resetExamFilters() {
    setExamQuery('')
    setSkillFilter('ALL')
    setPartFilter('ALL')
  }

  const selectedParts = exam?.parts.filter((p) => partCodes.includes(p.code)) ?? []
  const questionCount = selectedParts.reduce((s, p) => s + p.questionCount, 0)
  const listening = selectedParts.some((p) => p.skill === 'LISTENING')
  const wholeExam = !!exam && exam.parts.length > 0 && exam.parts.every((p) => partCodes.includes(p.code))

  function assignWhole(target: ExamSummaryDto) {
    setExamId(target.id)
    setPartCodes(target.parts.map((p) => p.code))
    setMinutes(Math.min(240, Math.max(1, Math.round(target.durationSeconds / 60))))
    setTitle((current) => (current.trim().length >= 3 ? current : target.title))
  }

  const saving = create.isPending || uploadAudio.isPending || uploadImages.isPending

  async function submit() {
    setFormError(null)
    if (!exam) {
      setFormError('Chọn một đề từ ngân hàng.')
      return
    }
    if (partCodes.length === 0) {
      setFormError('Chọn ít nhất một part.')
      return
    }
    if (title.trim().length < 3) {
      setFormError('Nhập tiêu đề bài tập.')
      return
    }
    const recipientError = validateRecipients(recipients, classesQuery.data ?? [])
    if (recipientError) {
      setFormError(recipientError)
      return
    }
    try {
      const created = await create.mutateAsync({
        title: title.trim(),
        description: description.trim() || undefined,
        examId: exam.id,
        partCodes,
        durationSeconds: Math.max(60, minutes * 60),
        dueAt: new Date(dueAt).toISOString(),
        ...toRecipientPayload(recipients),
        publish: true,
      })
      if (listening && audioFile) await uploadAudio.mutateAsync({ id: created.id, file: audioFile })
      if (imageFiles.length > 0) await uploadImages.mutateAsync({ id: created.id, files: imageFiles })
      setTitle('')
      setDescription('')
      setPartCodes([])
      setAudioFile(null)
      setImageFiles([])
      setComposerOpen(false)
      setPage(1)
      setNotice(flashNotice('Đã giao bài tập mới.'))
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Không giao được bài. Kiểm tra đề đã xuất bản và danh sách học viên.')
    }
  }

  async function handleQuickExtend(a: AssignmentDto, days: number) {
    const nextLocal = extendDueLocalInput(a.dueAt, days)
    try {
      await updateAssignment.mutateAsync({
        id: a.id,
        input: { dueAt: new Date(nextLocal).toISOString() },
      })
      setNotice(flashNotice(`Đã gia hạn thêm ${days} ngày.`))
    } catch (e) {
      setNotice(flashError(e instanceof ApiError ? e.message : 'Không gia hạn được bài tập.'))
    }
  }

  async function handleQuickAudio(a: AssignmentDto, file: File) {
    try {
      await uploadAudio.mutateAsync({ id: a.id, file })
      setNotice(flashNotice('Đã gắn file nghe.'))
    } catch (e) {
      setNotice(flashError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Không tải được file nghe.'))
    }
  }

  async function handleQuickSaveToBank(a: AssignmentDto) {
    try {
      await saveToBank.mutateAsync(a.id)
      setNotice(flashNotice('Đã lưu vào bộ đề.'))
    } catch (e) {
      setNotice(flashError(e instanceof ApiError ? e.message : 'Không lưu được vào bộ đề.'))
    }
  }

  async function handleQuickExport(a: AssignmentDto) {
    try {
      const file = await apiGetFile(`/assignments/${a.id}/report`)
      const url = URL.createObjectURL(file.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.filename
      link.click()
      URL.revokeObjectURL(url)
      setNotice(flashNotice(`Đang tải ${file.filename}`))
    } catch (e) {
      setNotice(flashError(e instanceof ApiError ? e.message : 'Không tải được báo cáo Excel.'))
    }
  }

  async function handleQuickReopen(a: AssignmentDto) {
    try {
      await reopenAssignment.mutateAsync(a.id)
      setNotice(flashNotice('Đã mở lại bài tập.'))
    } catch (e) {
      setNotice(flashError(e instanceof ApiError ? e.message : 'Không mở lại được bài tập.'))
    }
  }

  if (exams.error) return <QueryErrorRedirect error={exams.error} />
  if (assignments.error) return <QueryErrorRedirect error={assignments.error} />

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="serif text-3xl sm:text-4xl">Bài tập đã giao</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {canManage
              ? 'Theo dõi tiến độ nộp bài, gia hạn và kiểm tra kết quả theo lớp.'
              : 'Danh sách bài đã giao và tiến độ nộp bài của học viên.'}
          </p>
        </div>
        {canManage ? (
          <Button
            type="button"
            className="self-start rounded-xl sm:self-auto"
            onClick={() => setComposerOpen((v) => !v)}
          >
            <Plus className="size-4" aria-hidden="true" />
            {composerOpen ? 'Thu gọn khung giao bài' : 'Giao bài mới'}
          </Button>
        ) : null}
      </header>

      {canManage && composerOpen ? (
        <div className="space-y-4 rounded-2xl border border-gold/35 bg-paper p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gold/25 pb-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={composer === 'bank'}
                className={
                  composer === 'bank'
                    ? 'min-h-9 rounded-lg bg-button px-3.5 py-1.5 text-xs font-semibold text-button-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
                    : 'min-h-9 rounded-lg bg-cream px-3.5 py-1.5 text-xs font-semibold text-ink-soft ring-1 ring-ink/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
                }
                onClick={() => setComposer('bank')}
              >
                Từ bộ đề
              </button>
              <button
                type="button"
                aria-pressed={composer === 'fill'}
                className={
                  composer === 'fill'
                    ? 'min-h-9 rounded-lg bg-button px-3.5 py-1.5 text-xs font-semibold text-button-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
                    : 'min-h-9 rounded-lg bg-cream px-3.5 py-1.5 text-xs font-semibold text-ink-soft ring-1 ring-ink/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
                }
                onClick={() => setComposer('fill')}
              >
                Điền từ
              </button>
              <button
                type="button"
                aria-pressed={composer === 'game'}
                className={
                  composer === 'game'
                    ? 'min-h-9 rounded-lg bg-button px-3.5 py-1.5 text-xs font-semibold text-button-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
                    : 'min-h-9 rounded-lg bg-cream px-3.5 py-1.5 text-xs font-semibold text-ink-soft ring-1 ring-ink/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
                }
                onClick={() => setComposer('game')}
              >
                Trò chơi từ vựng
              </button>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-ink-soft transition hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
            >
              Thu gọn
            </button>
          </div>

          {composer === 'fill' ? (
            <FillAssignForm
              onAssigned={() => {
                setComposerOpen(false)
                setPage(1)
                setNotice(flashNotice('Đã giao bài điền từ mới.'))
              }}
            />
          ) : composer === 'game' ? (
            <VocabGameAssignForm
              onAssigned={() => {
                setComposerOpen(false)
                setPage(1)
                setNotice(flashNotice('Đã giao bài tập trò chơi từ vựng mới.'))
              }}
            />
          ) : (
            <div className="grid gap-6 lg:min-h-[34rem] lg:grid-cols-[1.1fr_0.9fr] lg:items-stretch">
              <div className="relative min-w-0">
                <Card className="flex max-h-[36rem] flex-col p-5 lg:absolute lg:inset-0 lg:max-h-none">
                  <div className="shrink-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="serif text-2xl">1. Chọn đề &amp; part</h2>
                      {published.length > 0 ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-ink-soft tabular-nums">
                            {hasActiveExamFilter ? `${filteredExams.length}/${published.length} đề` : `${published.length} đề`}
                          </span>
                          {hasActiveExamFilter ? (
                            <button
                              type="button"
                              onClick={resetExamFilters}
                              className="rounded-lg px-2 py-0.5 text-xs font-semibold text-gold-deep transition hover:bg-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                            >
                              Đặt lại
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    {published.length > 0 ? (
                      <div className="mt-3 space-y-2 rounded-2xl border border-gold/30 bg-paper p-3">
                        <div className="relative">
                          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
                          <Input
                            type="search"
                            aria-label="Tìm đề theo tên, mã đề hoặc part"
                            value={examQuery}
                            onChange={(e) => setExamQuery(e.target.value)}
                            placeholder="Tìm theo tên, mã đề hoặc part…"
                            className="pl-9 pr-9 text-sm [&::-webkit-search-cancel-button]:hidden"
                          />
                          {examQuery ? (
                            <button
                              type="button"
                              aria-label="Xóa từ khóa tìm kiếm"
                              onClick={() => setExamQuery('')}
                              className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-ink-soft transition hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                            >
                              <X className="size-3.5" />
                            </button>
                          ) : null}
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                          <div
                            role="group"
                            aria-label="Lọc theo kỹ năng"
                            className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-ink/15 bg-cream p-1"
                          >
                            <button
                              type="button"
                              aria-pressed={skillFilter === 'ALL'}
                              onClick={() => {
                                setSkillFilter('ALL')
                                setPartFilter((prev) => reconcilePartFilter(published, 'ALL', prev))
                              }}
                              className={`inline-flex h-full items-center justify-center rounded-lg px-3 text-sm font-semibold leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 ${
                                skillFilter === 'ALL' ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink'
                              }`}
                            >
                              Tất cả
                            </button>
                            {skillOptions.map((s) => (
                              <button
                                key={s.code}
                                type="button"
                                aria-pressed={skillFilter === s.code}
                                onClick={() => {
                                  setSkillFilter(s.code)
                                  setPartFilter((prev) => reconcilePartFilter(published, s.code, prev))
                                }}
                                className={`inline-flex h-full items-center justify-center rounded-lg px-3 text-sm font-semibold leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 ${
                                  skillFilter === s.code ? 'bg-button text-button-ink' : 'text-ink-soft hover:text-ink'
                                }`}
                              >
                                {s.name}
                              </button>
                            ))}
                          </div>

                          <SelectMenu
                            ariaLabel="Lọc theo Part"
                            value={activePartFilter}
                            highlighted={activePartFilter !== 'ALL'}
                            className="min-w-[11rem] flex-1"
                            menuClassName="right-0 w-auto"
                            options={[
                              {
                                value: 'ALL',
                                label:
                                  skillFilter === 'LISTENING'
                                    ? 'Tất cả Part (Listening)'
                                    : skillFilter === 'READING'
                                      ? 'Tất cả Part (Reading)'
                                      : 'Tất cả các Part',
                              },
                              ...partOptions.map((part) => ({
                                value: part.code,
                                label: part.name,
                                description: part.description,
                              })),
                            ]}
                            onChange={setPartFilter}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="ux-scroll mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                    {exams.isPending ? <p className="text-sm text-ink-soft">Đang tải ngân hàng…</p> : null}
                    {published.length === 0 && !exams.isPending ? (
                      <p className="text-sm text-ink-soft">
                        Chưa có đề xuất bản.{' '}
                        <Link to="/admin/exams" className="text-gold-deep">
                          Vào kho đề để import
                        </Link>
                        .
                      </p>
                    ) : null}
                    {published.length > 0 && filteredExams.length === 0 ? (
                      <div className="flex min-h-40 flex-col items-center justify-center rounded-2xl border border-dashed border-gold/40 bg-paper/70 p-5 text-center">
                        <p className="text-sm text-ink-soft">Không tìm thấy đề phù hợp với từ khóa hoặc bộ lọc đang chọn.</p>
                        <Button type="button" variant="paper" className="mt-3" onClick={resetExamFilters}>
                          Xóa bộ lọc
                        </Button>
                      </div>
                    ) : null}
                    {filteredExams.map((e) => (
                      <ExamPick
                        key={e.id}
                        exam={e}
                        selected={examId === e.id}
                        partCodes={examId === e.id ? partCodes : []}
                        onSelect={setExamId}
                        onParts={setPartCodes}
                        onWhole={() => assignWhole(e)}
                      />
                    ))}
                  </div>
                </Card>
              </div>

              <Card className="p-5">
                <h2 className="serif text-2xl">2. Thông tin giao bài</h2>
                <label className="mt-4 block text-sm font-medium" htmlFor="asg-title">
                  Tiêu đề
                </label>
                <Input id="asg-title" className="mt-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Part 5 + 6 tuần 12" />
                <label className="mt-3 block text-sm font-medium" htmlFor="asg-desc">
                  Ghi chú cho học viên
                </label>
                <Input id="asg-desc" className="mt-1" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Không bắt buộc" />
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium" htmlFor="asg-min">
                      Thời gian làm (phút)
                    </label>
                    <Input id="asg-min" className="mt-1" type="number" min={1} max={240} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 1)} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium" htmlFor="asg-due">
                      Hạn nộp
                    </label>
                    <CalendarDateTimePicker id="asg-due" className="mt-1" value={dueAt} onChange={setDueAt} />
                  </div>
                </div>
                <p className="mt-3 text-sm text-ink-soft">
                  {exam ? `${exam.title} • ${selectedParts.length} part • ${questionCount} câu` : 'Chưa chọn đề'}
                  {wholeExam ? ' • cả bộ đề' : ''}
                </p>
                {wholeExam ? (
                  <p className="mt-1 text-sm text-ink-soft">Khi mọi học viên nộp xong hoặc hết giờ, mở Xem bài làm để tải báo cáo Excel.</p>
                ) : null}
                {listening ? (
                  <div className="mt-4">
                    <FilePick
                      label="Chọn file nghe"
                      accept="audio/mpeg,audio/mp4,audio/wav,audio/x-m4a,.mp3,.m4a,.wav"
                      chosen={audioFile?.name ?? null}
                      hint="mp3, m4a hoặc wav, tối đa 80MB. Học viên nghe file này khi làm bài."
                      onFiles={(files) => setAudioFile(files[0] ?? null)}
                    />
                  </div>
                ) : null}
                <div className="mt-3">
                  <FilePick
                    label={listening ? 'Chọn ảnh đề Listening' : 'Chọn ảnh đoạn Reading'}
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    multiple
                    chosen={imageFiles.length > 0 ? imageFiles.map((file) => file.name).join(', ') : null}
                    hint={
                      listening
                        ? 'Ảnh hiện trong khung câu hỏi, rộng tối đa bằng khung để xem hết hình. Mỗi ảnh tối đa 8MB.'
                        : 'Ảnh hoặc bảng biểu hiện cùng đoạn đọc, vừa khung đề. Mỗi ảnh tối đa 8MB.'
                    }
                    onFiles={setImageFiles}
                  />
                </div>
                <AssignmentRecipientsPicker value={recipients} onChange={setRecipients} classes={classesQuery.data} />
                {formError ? (
                  <p className="mt-3 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
                    {formError}
                  </p>
                ) : null}
                <Button className="mt-4 w-full" disabled={saving} onClick={() => void submit()}>
                  {saving ? 'Đang giao…' : 'Giao bài tập'}
                </Button>
              </Card>
            </div>
          )}
        </div>
      ) : null}

      {/* Status Tabs */}
      <div className="ux-scroll flex items-center gap-1.5 overflow-x-auto border-b border-gold/30 pb-3" role="tablist" aria-label="Trạng thái bài tập">
        {statusTabs.map((item) => {
          const active = tab === item.key
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(item.key)
                setPage(1)
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 ${
                active ? 'bg-button text-button-ink' : 'text-ink-soft hover:bg-paper-2 hover:text-ink'
              }`}
            >
              <span>{item.label}</span>
              <span className="tabular-nums opacity-85">{item.count}</span>
            </button>
          )
        })}
      </div>

      {/* Single-row Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
              <Input
                type="search"
                aria-label="Tìm bài đã giao"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPage(1)
                }}
                placeholder="Tìm tên bài, mã đề, tên đề..."
                className="h-9 rounded-lg pl-9 pr-9 text-xs [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setQuery('')
                    setPage(1)
                  }}
                  className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-ink-soft transition hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>

            <button
              type="button"
              aria-expanded={mobileFiltersOpen}
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-ink/15 bg-cream px-3 text-xs font-semibold text-ink transition hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 lg:hidden"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              <span>Bộ lọc</span>
              {activeSelectCount > 0 ? (
                <span className="rounded-full bg-button px-1.5 py-0.5 text-xs leading-none text-button-ink tabular-nums">
                  {activeSelectCount}
                </span>
              ) : null}
            </button>
          </div>

          <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center`}>
            <SelectMenu
              size="sm"
              ariaLabel="Lọc theo lớp"
              value={classFilter}
              highlighted={classFilter !== 'ALL'}
              className="min-w-[9.5rem]"
              options={classOptions}
              onChange={(v) => {
                setClassFilter(v)
                setPage(1)
              }}
            />

            <SelectMenu
              size="sm"
              ariaLabel="Lọc theo loại bài"
              value={typeFilter}
              highlighted={typeFilter !== 'ALL'}
              className="min-w-[8.5rem]"
              options={[
                { value: 'ALL', label: 'Tất cả loại bài' },
                { value: 'WHOLE', label: 'Cả bộ đề' },
                { value: 'PART', label: 'Luyện Part' },
                { value: 'FILL', label: 'Điền từ' },
                { value: 'VOCAB_GAME', label: 'Trò chơi từ vựng' },
              ]}
              onChange={(v) => {
                setTypeFilter(v)
                setPage(1)
              }}
            />

            <SelectMenu
              size="sm"
              ariaLabel="Lọc theo kỹ năng"
              value={skillScopeFilter}
              highlighted={skillScopeFilter !== 'ALL'}
              className="min-w-[9.5rem]"
              options={[
                { value: 'ALL', label: 'Tất cả kỹ năng' },
                { value: 'LISTENING', label: 'Listening (P1–P4)' },
                { value: 'READING', label: 'Reading (P5–P7 / Điền từ)' },
              ]}
              onChange={(v) => {
                setSkillScopeFilter(v)
                setPage(1)
              }}
            />

            <SelectMenu
              size="sm"
              ariaLabel="Lọc theo hạn nộp"
              value={dueFilter}
              highlighted={dueFilter !== 'ALL'}
              className="min-w-[8.5rem]"
              options={[
                { value: 'ALL', label: 'Tất cả hạn nộp' },
                { value: 'TODAY', label: 'Hạn hôm nay' },
                { value: 'NEXT_7', label: '7 ngày tới' },
                { value: 'OVERDUE', label: 'Đã quá hạn' },
              ]}
              onChange={(v) => {
                setDueFilter(v)
                setPage(1)
              }}
            />

            <SelectMenu
              size="sm"
              ariaLabel="Sắp xếp bài tập"
              value={sort}
              highlighted={sort !== 'newest'}
              className="min-w-[9.5rem]"
              menuClassName="right-0 left-auto"
              options={[
                { value: 'newest', label: 'Mới giao nhất' },
                { value: 'dueAsc', label: 'Hạn nộp gần nhất' },
                { value: 'progressAsc', label: 'Nộp ít nhất trước' },
              ]}
              onChange={(v) => {
                setSort(v)
                setPage(1)
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-ink-soft tabular-nums">
            {totalAssignments === 0
              ? '0 bài tập'
              : `Hiển thị ${startIdx + 1}–${startIdx + pageItems.length} trên ${totalAssignments} bài`}
          </span>
          {activeChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => clearOneChip(chip.key)}
                  className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-cream px-2 py-1 text-xs text-ink transition hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                >
                  <span>{chip.label}</span>
                  <X className="size-3" aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-1.5 py-1 text-xs font-semibold text-gold-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
              >
                Xóa tất cả bộ lọc
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* 4x4 Grid & Pagination */}
      <section ref={gridAnchorRef} id="assignments-grid-anchor" className="scroll-mt-4 space-y-5">
        {assignments.isPending ? (
          <div className="grid grid-cols-1 gap-4 animate-pulse sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true" aria-label="Đang tải bài đã giao">
            <div className="h-44 rounded-2xl bg-paper-2" />
            <div className="h-44 rounded-2xl bg-paper-2" />
            <div className="h-44 rounded-2xl bg-paper-2" />
            <div className="h-44 rounded-2xl bg-paper-2" />
          </div>
        ) : totalAssignments === 0 ? (
          <Card className="border-dashed p-8 text-center">
            <p className="text-sm text-ink-soft">
              {allAssignments.length === 0 ? 'Chưa có bài tập nào được giao.' : 'Không có bài nào khớp bộ lọc.'}
            </p>
            {allAssignments.length > 0 ? (
              <Button type="button" variant="paper" className="mt-3 rounded-lg px-3.5 py-1.5 text-xs" onClick={resetAllFilters}>
                Xóa bộ lọc
              </Button>
            ) : null}
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {pageItems.map((a) => (
              <AssignmentCard
                key={a.id}
                assignment={a}
                canManage={canManage}
                onOpenDrawer={() => setDrawerId(a.id)}
                onExtend={(days) => void handleQuickExtend(a, days)}
                onUploadAudio={(file) => void handleQuickAudio(a, file)}
                onSaveToBank={() => void handleQuickSaveToBank(a)}
                onExportExcel={() => void handleQuickExport(a)}
                onRequestClose={() => {
                  setCloseError(null)
                  setConfirmClose(a)
                }}
                onReopen={() => void handleQuickReopen(a)}
                onRequestDelete={() => {
                  setDeleteError(null)
                  setConfirmDelete(a)
                }}
              />
            ))}
          </div>
        )}

        {totalAssignments > ASSIGNMENT_PAGE_SIZE ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gold/25 pt-4 text-xs">
            <span className="text-ink-soft tabular-nums">
              Trang {safePage} / {totalPages}
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => goToPage(safePage - 1)}
                className="rounded-lg border border-ink/15 bg-cream px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-paper-2 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ← Trước
              </button>
              {buildPageItems(safePage, totalPages).map((item, idx) =>
                item === 'ellipsis' ? (
                  <span key={`ellipsis-${idx}`} className="px-2 text-ink-soft select-none" aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    aria-current={item === safePage ? 'page' : undefined}
                    onClick={() => goToPage(item)}
                    className={`min-w-8 rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition ${
                      item === safePage
                        ? 'border-button bg-button text-button-ink'
                        : 'border-ink/15 bg-cream text-ink hover:bg-paper-2'
                    }`}
                  >
                    {item}
                  </button>
                ),
              )}
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => goToPage(safePage + 1)}
                className="rounded-lg border border-ink/15 bg-cream px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-paper-2 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Sau →
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {drawerAssignment ? (
        <AssignmentDetailDrawer
          assignment={drawerAssignment}
          canManage={canManage}
          onClose={() => setDrawerId(null)}
          onRequestCloseAssignment={(a) => {
            setCloseError(null)
            setConfirmClose(a)
          }}
          onNotify={setNotice}
        />
      ) : null}

      {confirmClose ? (
        <Modal
          title="Đóng bài tập?"
          dismissible={!closeAssignment.isPending}
          onClose={() => !closeAssignment.isPending && setConfirmClose(null)}
        >
          <p className="text-sm text-ink-soft">
            Học viên chưa nộp <strong className="text-ink">{confirmClose.title}</strong> sẽ không thể làm tiếp hoặc nộp mới sau khi đóng. Bài đã nộp vẫn được giữ nguyên.
          </p>
          {closeError ? (
            <p className="mt-3 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
              {closeError}
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="paper" disabled={closeAssignment.isPending} onClick={() => setConfirmClose(null)}>
              Hủy
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={closeAssignment.isPending}
              onClick={() => {
                const target = confirmClose
                setCloseError(null)
                void closeAssignment.mutateAsync(target.id).then(
                  () => {
                    setConfirmClose(null)
                    setNotice(flashNotice('Đã đóng bài tập.'))
                  },
                  (err: unknown) => setCloseError(err instanceof ApiError ? err.message : 'Không đóng được bài tập.'),
                )
              }}
            >
              {closeAssignment.isPending ? 'Đang đóng…' : 'Đóng bài'}
            </Button>
          </div>
        </Modal>
      ) : null}

      {confirmDelete ? (
        <Modal
          title="Xóa bài tập?"
          dismissible={!deleteAssignment.isPending}
          onClose={() => !deleteAssignment.isPending && setConfirmDelete(null)}
        >
          <p className="text-sm text-ink-soft">
            Bài <strong className="text-ink">{confirmDelete.title}</strong> cùng lượt làm bài của học viên trong đợt giao này sẽ bị xóa khỏi hệ thống. Không khôi phục được.
          </p>
          {deleteError ? (
            <p className="mt-3 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
              {deleteError}
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="paper" disabled={deleteAssignment.isPending} onClick={() => setConfirmDelete(null)}>
              Hủy
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deleteAssignment.isPending}
              onClick={() => {
                const target = confirmDelete
                setDeleteError(null)
                void deleteAssignment.mutateAsync(target.id).then(
                  () => {
                    setConfirmDelete(null)
                    if (drawerId === target.id) setDrawerId(null)
                    setNotice(flashNotice('Đã xóa bài tập.'))
                  },
                  (err: unknown) => setDeleteError(err instanceof ApiError ? err.message : 'Không xóa được bài tập.'),
                )
              }}
            >
              {deleteAssignment.isPending ? 'Đang xóa…' : 'Xóa'}
            </Button>
          </div>
        </Modal>
      ) : null}

      <CornerNotice notice={notice} />
    </div>
  )
}

function AssignmentCard({
  assignment,
  canManage,
  onOpenDrawer,
  onExtend,
  onUploadAudio,
  onSaveToBank,
  onExportExcel,
  onRequestClose,
  onReopen,
  onRequestDelete,
}: {
  assignment: AssignmentDto
  canManage: boolean
  onOpenDrawer: () => void
  onExtend: (days: number) => void
  onUploadAudio: (file: File) => void
  onSaveToBank: () => void
  onExportExcel: () => void
  onRequestClose: () => void
  onReopen: () => void
  onRequestDelete: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const audioInputRef = useRef<HTMLInputElement>(null)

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

  const badge = getAssignmentCardBadge(assignment)
  const due = formatAssignmentDueLine(assignment)
  const classLabel = formatAssignmentClassLabel(assignment)
  const scopeText = formatAssignmentScopeText(assignment)
  const pct = assignment.studentCount > 0 ? Math.round((assignment.submittedCount / assignment.studentCount) * 100) : 0
  const hasListening = hasListeningPart(assignment)
  const canExport = assignment.wholeExam && isAssignmentFullySubmitted(assignment)

  return (
    <Card className="relative flex h-full flex-col rounded-xl p-4 transition hover:border-button/60">
      <div className="flex min-h-[24px] items-center justify-between gap-2">
        <span className="truncate text-xs text-ink-soft">{classLabel}</span>
        {badge ? (
          <Badge tone={badge.tone} className="shrink-0 px-2 py-0.5 text-xs normal-case tracking-normal">
            {badge.label}
          </Badge>
        ) : null}
      </div>

      <h3 className="mt-2 min-h-[2.75rem] line-clamp-2 text-sm font-semibold leading-snug text-ink">{assignment.title}</h3>

      <p className="mt-1.5 truncate text-xs text-ink-soft">
        {assignment.kind === 'VOCAB_GAME'
          ? `${assignment.examTitle} · ${scopeText}`
          : `${assignment.examCode} · ${scopeText} · ${Math.round(assignment.durationSeconds / 60)} phút`}
      </p>

      <p className={`mt-1 text-xs ${due.overdue ? 'font-medium text-danger' : 'text-ink-soft'}`}>{due.text}</p>

      <div className="mt-3 space-y-1.5">
        <div className="flex items-center justify-between text-xs tabular-nums">
          <span className="font-medium text-ink">
            {assignment.submittedCount}/{assignment.studentCount} đã nộp
          </span>
          <span className="text-ink-soft">{pct}%</span>
        </div>
        <div className="h-1 w-full overflow-hidden rounded-full bg-paper-2">
          <div className={`h-full rounded-full ${pct === 100 ? 'bg-success-fill' : 'bg-button'}`} style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-ink/10 pt-3 mt-4">
        <button
          type="button"
          onClick={onOpenDrawer}
          className="rounded-lg border border-ink/15 bg-transparent px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
        >
          Xem bài làm
        </button>

        {canManage || canExport ? (
          <div ref={menuRef} className="relative">
            <button
              type="button"
              aria-label={`Thao tác khác cho ${assignment.title}`}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="flex size-8 items-center justify-center rounded-lg border border-ink/15 bg-transparent text-ink-soft transition hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
            >
              <MoreHorizontal className="size-4" />
            </button>
            <input
              ref={audioInputRef}
              type="file"
              hidden
              accept="audio/mpeg,audio/mp4,audio/wav,audio/x-m4a,.mp3,.m4a,.wav"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) onUploadAudio(file)
              }}
            />
            {menuOpen ? (
              <div className="absolute top-full right-0 z-30 mt-1 w-44 rounded-xl border border-gold/40 bg-cream p-1 text-left shadow-[0_14px_36px_rgba(15,23,42,0.18)]">
                {canManage ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onExtend(1)
                      }}
                      className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition hover:bg-paper"
                    >
                      Gia hạn 1 ngày
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onExtend(3)
                      }}
                      className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition hover:bg-paper"
                    >
                      Gia hạn 3 ngày
                    </button>
                    {hasListening ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          audioInputRef.current?.click()
                        }}
                        className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition hover:bg-paper"
                      >
                        Gắn file nghe
                      </button>
                    ) : null}
                    {assignment.fillBlank && !assignment.inBank ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          onSaveToBank()
                        }}
                        className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition hover:bg-paper"
                      >
                        Lưu vào bộ đề
                      </button>
                    ) : null}
                  </>
                ) : null}
                {canExport ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      onExportExcel()
                    }}
                    className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition hover:bg-paper"
                  >
                    Xuất Excel
                  </button>
                ) : null}
                {canManage ? (
                  <>
                    <hr className="my-1 border-gold/25" />
                    {assignment.status === 'PUBLISHED' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          onRequestClose()
                        }}
                        className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition hover:bg-paper"
                      >
                        Đóng bài
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          onReopen()
                        }}
                        className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition hover:bg-paper"
                      >
                        Mở lại
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onRequestDelete()
                      }}
                      className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-danger transition hover:bg-danger-soft"
                    >
                      Xóa
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  )
}

function ExamPick({
  exam,
  selected,
  partCodes,
  onSelect,
  onParts,
  onWhole,
}: {
  exam: ExamSummaryDto
  selected: boolean
  partCodes: string[]
  onSelect: (id: string) => void
  onParts: (codes: string[]) => void
  onWhole: () => void
}) {
  return (
    <div className={`rounded-2xl border p-4 ${selected ? 'border-gold-deep bg-teal-soft/40' : 'border-gold/30 bg-cream'}`}>
      <button
        type="button"
        aria-pressed={selected}
        className="min-h-10 w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
        onClick={() => onSelect(exam.id)}
      >
        <p className="font-semibold">{exam.title}</p>
        <p className="text-xs text-ink-soft">
          {exam.code} • {exam.totalQuestions} câu
        </p>
      </button>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="min-h-10 rounded-full bg-button px-3 py-1.5 text-xs font-semibold text-button-ink transition hover:bg-button-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
          onClick={onWhole}
        >
          Giao cả bộ đề
        </button>
        {exam.parts.map((p) => {
          const on = selected && partCodes.includes(p.code)
          return (
            <button
              key={p.code}
              type="button"
              aria-pressed={on}
              className={`min-h-10 rounded-full px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 ${on ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft'}`}
              onClick={() => {
                if (!selected) {
                  onSelect(exam.id)
                  onParts([p.code])
                  return
                }
                onParts(partCodes.includes(p.code) ? partCodes.filter((c) => c !== p.code) : [...partCodes, p.code])
              }}
            >
              {partName(p.code).split(' — ')[0]} · {p.questionCount} câu
            </button>
          )
        })}
      </div>
    </div>
  )
}
