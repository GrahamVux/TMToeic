import { useAuth } from '@/app/AuthContext'
import { AccountAvatar } from '@/components/ui/AccountAvatar'
import { Button, buttonClasses } from '@/components/ui/Button'
import { InlineLoading } from '@/components/ui/LoadingScreen'
import { Badge, Card, Input } from '@/components/ui/Primitives'
import { SelectMenu, type SelectMenuOption } from '@/components/ui/SelectMenu'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { useClassReport } from '@/features/progress/progress.queries'
import { ApiError, downloadApiFile } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatGoal, INACTIVE_AFTER_DAYS, SUPPORT_ACCURACY_BELOW, type SortDir, type UserSortField, type UserStatus } from '@toeic/shared'
import { ArrowDown, ArrowUp, ArrowUpDown, Download } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ClassFilterCombobox, ClassSelect, CreateClassButton, SelectedClassBar } from './ClassRooms'
import { buildPageItems } from './pagination'
import { InactiveList } from '@/features/teacher/reports/ReportsPage'
import { AccountActions } from './StudentDialogs'
import { TeacherAccessPanel } from './TeacherManagement'
import { exportStudentsUrl, useBulkAssignClass, useBulkSetUserStatus, useClasses, useStudentStats, useStudents, type StudentFilters } from './users.queries'

const PAGE_SIZE = 10

type StudentSortValue = `${UserSortField}:${SortDir}`

const STUDENT_SORT_OPTIONS: ReadonlyArray<SelectMenuOption<StudentSortValue>> = [
  { value: 'createdAt:desc', label: 'Mới nhất' },
  { value: 'createdAt:asc', label: 'Cũ nhất' },
  { value: 'fullName:asc', label: 'Tên A → Z' },
  { value: 'fullName:desc', label: 'Tên Z → A' },
  { value: 'studentCode:asc', label: 'Mã HV tăng dần' },
  { value: 'studentCode:desc', label: 'Mã HV giảm dần' },
  { value: 'targetScore:desc', label: 'Mục tiêu cao → thấp' },
  { value: 'targetScore:asc', label: 'Mục tiêu thấp → cao' },
  { value: 'status:asc', label: 'Trạng thái: Hoạt động trước' },
  { value: 'status:desc', label: 'Trạng thái: Đã khóa trước' },
]

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return v
}

export function TeacherDashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const grants = user?.permissions
  const isAdmin = user?.role === 'ADMIN'
  const canCreate = isAdmin || !!grants?.createStudents
  const canAssign = isAdmin || !!grants?.manageAssignments
  const canView = isAdmin || !!grants?.viewProgress
  const canSeeStudents = isAdmin || canCreate || canAssign || canView
  const canBulk = isAdmin || canCreate

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<UserStatus | ''>('')
  const [pendingFirstLogin, setPendingFirstLogin] = useState<'true' | ''>('')
  const [sortBy, setSortBy] = useState<UserSortField>('createdAt')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [page, setPage] = useState(1)
  const [jumpInput, setJumpInput] = useState('')
  const [classId, setClassId] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkClassId, setBulkClassId] = useState('')
  const [bulkError, setBulkError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [teachersOpen, setTeachersOpen] = useState(false)

  const q = useDebounced(search.trim())
  const rooms = useClasses()
  const roomList = rooms.data ?? []
  const openRooms = roomList.filter((r) => !r.closedAt)
  const knownClassId = !rooms.data || roomList.some((room) => room.id === classId) ? classId : ''
  const selectedRoom = roomList.find((room) => room.id === knownClassId) ?? null

  const filters: StudentFilters = {
    q,
    status,
    pendingFirstLogin,
    classId: knownClassId,
    sortBy,
    sortDir,
    page,
    pageSize: PAGE_SIZE,
  }
  const students = useStudents(filters, canSeeStudents)
  const stats = useStudentStats(canSeeStudents, knownClassId)
  const bulkStatus = useBulkSetUserStatus()
  const bulkAssign = useBulkAssignClass()

  const items = students.data?.items ?? []
  const total = students.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  useEffect(() => {
    if (page > pages) setPage(pages)
  }, [page, pages])

  useEffect(() => {
    setSelectedIds([])
    setBulkError(null)
  }, [q, status, pendingFirstLogin, knownClassId, page])

  function submitPageJump(e: FormEvent) {
    e.preventDefault()
    const parsed = Number.parseInt(jumpInput.trim(), 10)
    if (!Number.isFinite(parsed)) return
    setPage(Math.min(pages, Math.max(1, parsed)))
    setJumpInput('')
  }

  function toggleSort(field: UserSortField) {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortBy(field)
      setSortDir(field === 'targetScore' || field === 'createdAt' ? 'desc' : 'asc')
    }
    setPage(1)
  }

  function applyKpiFilter(nextStatus: UserStatus | '', nextPending: 'true' | '') {
    setStatus(nextStatus)
    setPendingFirstLogin(nextPending)
    setPage(1)
  }

  const pageIds = items.map((u) => u.id)
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))

  function toggleSelectAll() {
    if (allOnPageSelected) setSelectedIds([])
    else setSelectedIds(pageIds)
  }

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  async function runBulkStatus(nextStatus: UserStatus) {
    if (selectedIds.length === 0) return
    setBulkError(null)
    try {
      await bulkStatus.mutateAsync({ userIds: selectedIds, status: nextStatus })
      setSelectedIds([])
    } catch (err) {
      setBulkError(err instanceof ApiError ? err.message : 'Không cập nhật được trạng thái hàng loạt.')
    }
  }

  async function runBulkAssign() {
    if (selectedIds.length === 0 || !bulkClassId) return
    setBulkError(null)
    try {
      await bulkAssign.mutateAsync({ userIds: selectedIds, classId: bulkClassId })
      setSelectedIds([])
      setBulkClassId('')
    } catch (err) {
      setBulkError(err instanceof ApiError ? err.message : 'Không chuyển lớp hàng loạt được.')
    }
  }

  async function handleExport() {
    if (exporting) return
    setExporting(true)
    setExportError(null)
    try {
      await downloadApiFile(
        exportStudentsUrl({ q, status, pendingFirstLogin, classId: knownClassId, sortBy, sortDir }),
        'danh-sach-hoc-vien.xlsx',
      )
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : 'Không xuất được file Excel.')
    } finally {
      setExporting(false)
    }
  }

  const hasActiveFilter = Boolean(q || status || pendingFirstLogin || knownClassId)
  const colSpan = canBulk ? 6 : 5

  if (students.isError) return <QueryErrorRedirect error={students.error} />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold tracking-[0.06em] text-gold-deep uppercase">Cổng quản lý đào tạo</p>
          <h1 className="serif mt-2 text-3xl sm:text-4xl">Quản lý Lớp & Học viên</h1>
          <p className="mt-2 text-sm text-ink-soft">Lọc theo lớp hoặc trạng thái ngay bên dưới; bấm vào 1 lớp để thêm học viên, nhập Excel hoặc đóng lớp.</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {isAdmin ? <CreateClassButton /> : null}
          {isAdmin ? (
            <Button
              variant="navy"
              type="button"
              onClick={() => {
                setTeachersOpen(true)
                window.setTimeout(() => {
                  document.getElementById('tai-khoan-giao-vien')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }, 40)
              }}
            >
              Thêm giáo viên
            </Button>
          ) : null}
          {canAssign ? <Link to="/admin/assignments" className={buttonClasses('paper')}>Giao bài tập</Link> : null}
          {canAssign ? <Link to="/admin/exams" className={buttonClasses('navy')}>Import đề</Link> : null}
        </div>
      </div>

      {rooms.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          <span>Không tải được danh sách lớp.</span>
          <Button type="button" variant="paper" onClick={() => void rooms.refetch()}>Thử lại</Button>
        </div>
      ) : !rooms.isPending && roomList.length === 0 ? (
        <Card className="p-4">
          <p className="text-sm text-ink-soft">
            {isAdmin
              ? 'Chưa có lớp nào. Bấm "+ Tạo lớp" ở góc trên để tạo lớp đầu tiên rồi thêm học viên.'
              : 'Admin chưa giao lớp nào cho tài khoản này. Bạn chỉ quản lý học viên của lớp được giao.'}
          </p>
        </Card>
      ) : null}

      {!canSeeStudents ? (
        <Card className="p-6">
          <p className="text-sm text-ink-soft">Tài khoản này chưa được cấp quyền. Quản trị viên cần bật tạo học viên, giao bài hoặc xem tiến độ.</p>
        </Card>
      ) : null}

      {canSeeStudents ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            <Stat
              title="Tổng học viên"
              value={stats.data?.total}
              meta={knownClassId ? 'Trong lớp đang chọn' : 'Mọi lớp bạn được xem'}
              active={status === '' && pendingFirstLogin === ''}
              onClick={() => applyKpiFilter('', '')}
            />
            <Stat
              title="Đang hoạt động"
              value={stats.data?.active}
              meta="Có thể đăng nhập"
              active={status === 'ACTIVE' && pendingFirstLogin === ''}
              onClick={() => applyKpiFilter('ACTIVE', '')}
            />
            <Stat
              title="Chưa đổi mật khẩu tạm"
              value={stats.data?.pendingFirstLogin}
              meta="Cần nhắc đăng nhập lần đầu"
              active={pendingFirstLogin === 'true'}
              onClick={() => applyKpiFilter('', 'true')}
            />
            <Stat
              title="Đã khóa"
              value={stats.data?.disabled}
              meta="Không thể đăng nhập"
              active={status === 'DISABLED'}
              onClick={() => applyKpiFilter('DISABLED', '')}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {roomList.length > 0 ? (
                <ClassFilterCombobox
                  rooms={roomList}
                  selectedId={knownClassId}
                  onSelect={(id) => {
                    setClassId(id)
                    setPage(1)
                  }}
                />
              ) : null}
              <SelectMenu
                ariaLabel="Sắp xếp học viên"
                value={`${sortBy}:${sortDir}` as StudentSortValue}
                options={STUDENT_SORT_OPTIONS}
                icon={<ArrowUpDown className="size-4 shrink-0 text-ink-soft" aria-hidden="true" />}
                highlighted={sortBy !== 'createdAt' || sortDir !== 'desc'}
                buttonClassName="min-w-[11rem]"
                onChange={(val) => {
                  const [nextBy, nextDir] = val.split(':') as [UserSortField, SortDir]
                  setSortBy(nextBy)
                  setSortDir(nextDir)
                  setPage(1)
                }}
              />
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Input
                className="w-full sm:w-64"
                placeholder="Tìm theo tên hoặc mã HV (TM-1000)…"
                aria-label="Tìm học viên"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
              />
              <Button
                type="button"
                variant="paper"
                loading={exporting}
                disabled={total === 0}
                onClick={() => void handleExport()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {exporting ? null : <Download className="size-4" />}
                {exporting ? 'Đang xuất…' : 'Xuất Excel'}
              </Button>
            </div>
          </div>

          {exportError ? (
            <p role="alert" className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
              {exportError}
            </p>
          ) : null}

          {selectedRoom ? (
            <SelectedClassBar key={selectedRoom.id} room={selectedRoom} isAdmin={isAdmin} canCreate={canCreate} />
          ) : null}

          {canBulk && selectedIds.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-button/40 bg-button-soft px-4 py-2.5 text-sm">
              <span className="font-semibold text-ink tabular-nums">Đã chọn {selectedIds.length} học viên</span>
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && openRooms.length > 0 ? (
                  <div className="flex items-center gap-1.5">
                    <SelectMenu
                      size="sm"
                      ariaLabel="Chọn lớp để chuyển hàng loạt"
                      placeholder="Chuyển sang lớp…"
                      value={bulkClassId}
                      options={openRooms.map((r) => ({ value: r.id, label: r.name }))}
                      buttonClassName="min-w-[10.5rem]"
                      onChange={setBulkClassId}
                    />
                    <Button
                      type="button"
                      variant="navy"
                      className="h-9 px-3 py-1 text-xs"
                      loading={bulkAssign.isPending}
                      disabled={!bulkClassId}
                      onClick={() => void runBulkAssign()}
                    >
                      {bulkAssign.isPending ? 'Đang chuyển…' : 'Chuyển'}
                    </Button>
                  </div>
                ) : null}
                <Button
                  type="button"
                  variant="paper"
                  className="h-9 px-3 py-1 text-xs"
                  disabled={bulkStatus.isPending}
                  onClick={() => void runBulkStatus('ACTIVE')}
                >
                  Mở khóa
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  className="h-9 px-3 py-1 text-xs"
                  disabled={bulkStatus.isPending}
                  onClick={() => void runBulkStatus('DISABLED')}
                >
                  Khóa
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-9 px-2.5 py-1 text-xs"
                  onClick={() => setSelectedIds([])}
                >
                  Bỏ chọn
                </Button>
              </div>
              {bulkError ? <p role="alert" className="w-full text-xs text-danger">{bulkError}</p> : null}
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-2xl border border-gold/35 bg-cream">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-paper text-xs tracking-wide text-ink-soft uppercase">
                <tr>
                  {canBulk ? (
                    <th className="w-10 px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả học viên trong trang"
                        checked={allOnPageSelected}
                        onChange={toggleSelectAll}
                        className="size-4 accent-button"
                      />
                    </th>
                  ) : null}
                  <th className="whitespace-nowrap px-4 py-3" aria-sort={sortBy === 'fullName' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => toggleSort('fullName')} className="inline-flex items-center gap-1 font-semibold uppercase hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50">
                      Học viên
                      <SortIcon active={sortBy === 'fullName'} dir={sortDir} />
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-4 py-3">Lớp</th>
                  <th className="whitespace-nowrap px-4 py-3" aria-sort={sortBy === 'status' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 font-semibold uppercase hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50">
                      Trạng thái
                      <SortIcon active={sortBy === 'status'} dir={sortDir} />
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-4 py-3" aria-sort={sortBy === 'targetScore' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => toggleSort('targetScore')} className="inline-flex items-center gap-1 font-semibold uppercase hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50">
                      Mục tiêu
                      <SortIcon active={sortBy === 'targetScore'} dir={sortDir} />
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {students.isPending ? (
                  <tr>
                    <td colSpan={colSpan} className="px-4 py-10 text-center">
                      <InlineLoading message="Đang tải danh sách…" className="justify-center" />
                    </td>
                  </tr>
                ) : !items.length ? (
                  <tr>
                    <td colSpan={colSpan} className="px-4 py-10 text-center text-ink-soft">
                      {hasActiveFilter ? 'Không có học viên khớp bộ lọc.' : 'Chưa có học viên nào. Hãy chọn một lớp rồi thêm hoặc nhập file Excel.'}
                    </td>
                  </tr>
                ) : (
                  items.map((u) => {
                    const checked = selectedIds.includes(u.id)
                    return (
                      <tr
                        key={u.id}
                        className={cn(
                          'border-t border-gold/25 odd:bg-cream even:bg-paper-2/50 hover:bg-row-hover! transition-colors',
                          canView && 'cursor-pointer',
                        )}
                        onDoubleClick={(e) => {
                          if (!canView) return
                          const target = e.target as HTMLElement | null
                          if (!target || !e.currentTarget.contains(target)) return
                          if (target.closest('a, button, select, input, [role="dialog"]')) return
                          navigate(`/admin/students/${u.id}`)
                        }}
                      >
                        {canBulk ? (
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Chọn ${u.fullName}`}
                              checked={checked}
                              onChange={() => toggleSelectOne(u.id)}
                              className="size-4 accent-button"
                            />
                          </td>
                        ) : null}
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            <AccountAvatar name={u.fullName} url={u.avatarUrl} frameId={u.avatarFrame} className="size-9 shrink-0 text-xs" />
                            <div className="min-w-0">
                              <p className="whitespace-nowrap font-semibold">{u.fullName}</p>
                              <p className="max-w-[240px] truncate text-xs text-ink-soft">{u.studentCode}{u.email ? ` • ${u.email}` : ''}</p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          {isAdmin ? (
                            <ClassSelect userId={u.id} classId={u.classId} />
                          ) : (
                            <span className="whitespace-nowrap text-sm text-ink-soft">{u.className ?? 'Chưa xếp lớp'}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          {u.status === 'DISABLED' ? (
                            <Badge tone="danger" className="whitespace-nowrap">Đã khóa</Badge>
                          ) : u.mustChangePassword ? (
                            <Badge tone="warn" className="whitespace-nowrap">Chờ đăng nhập lần đầu</Badge>
                          ) : (
                            <Badge tone="olive" className="whitespace-nowrap">Hoạt động</Badge>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{formatGoal(u.goal) ?? '—'}</td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <div className="flex flex-nowrap items-center justify-end gap-2">
                            <AccountActions user={u} compact />
                            {canView ? <Link to={`/admin/students/${u.id}#bai-lam`} className={buttonClasses('paper', 'whitespace-nowrap px-3 py-1.5 text-xs')}>Bài làm</Link> : null}
                            {canView ? <Link to={`/admin/students/${u.id}`} className={buttonClasses('paper', 'whitespace-nowrap px-3 py-1.5 text-xs')}>Hồ sơ</Link> : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
            {total > 0 && (
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gold/25 px-4 py-3 text-sm text-ink-soft">
                <span className="whitespace-nowrap tabular-nums">
                  Hiển thị {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} / {total} học viên
                </span>
                {pages > 1 ? (
                  <div className="flex items-center gap-1">
                    {buildPageItems(page, pages).map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span key={`ellipsis-${idx}`} className="px-1.5 text-xs select-none" aria-hidden="true">…</span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          aria-current={item === page ? 'page' : undefined}
                          className={`grid size-9 place-items-center rounded-full text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 ${
                            item === page ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft hover:text-ink'
                          }`}
                          onClick={() => setPage(item)}
                        >
                          {item}
                        </button>
                      ),
                    )}
                  </div>
                ) : null}
                {pages > 5 ? (
                  <form onSubmit={submitPageJump} className="flex items-center gap-1.5">
                    <label htmlFor="student-page-jump" className="text-xs whitespace-nowrap">Trang</label>
                    <input
                      id="student-page-jump"
                      type="number"
                      min={1}
                      max={pages}
                      inputMode="numeric"
                      placeholder={String(page)}
                      value={jumpInput}
                      onChange={(e) => setJumpInput(e.target.value)}
                      className="h-9 w-16 rounded-lg border border-gold/40 bg-cream px-2 text-center text-xs text-ink tabular-nums outline-none focus:border-button focus:ring-2 focus:ring-button/40"
                    />
                    <Button type="submit" variant="paper" className="h-9 px-2.5 py-1 text-xs">Đi</Button>
                  </form>
                ) : null}
              </div>
            )}
          </div>
        </>
      ) : null}

      {isAdmin ? <TeacherAccessPanel open={teachersOpen} onOpenChange={setTeachersOpen} /> : null}
      {canView ? <NeedsAttention /> : null}
    </div>
  )
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ArrowUpDown className="size-3.5 opacity-45" aria-hidden="true" />
  return dir === 'asc' ? <ArrowUp className="size-3.5 text-button" aria-hidden="true" /> : <ArrowDown className="size-3.5 text-button" aria-hidden="true" />
}

function Stat({
  title,
  value,
  meta,
  active,
  onClick,
}: {
  title: string
  value?: number
  meta: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'ui-card cursor-pointer rounded-2xl border bg-cream p-5 text-left shadow-[0_12px_40px_rgba(15,23,42,0.06)] transition hover:border-button/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
        active ? 'border-button ring-2 ring-button/25' : 'border-gold/35',
      )}
    >
      <p className="text-xs text-ink-soft">{title}</p>
      <p className="serif mt-2 text-4xl tabular-nums">{value ?? '—'}</p>
      <p className="mt-1 text-xs text-ink-soft">{meta}</p>
    </button>
  )
}

function NeedsAttention() {
  const report = useClassReport()
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="serif text-2xl">Học viên cần lưu tâm</h2>
          <p className="mt-1 text-xs text-ink-soft">Tỉ lệ đúng dưới {SUPPORT_ACCURACY_BELOW}%, từ {INACTIVE_AFTER_DAYS} ngày không làm bài, hoặc bài giao đã quá hạn mà chưa nộp.</p>
        </div>
        <Link to="/admin/reports#luu-tam" className={buttonClasses('paper', 'px-3 py-1.5 text-xs')}>Xem đầy đủ</Link>
      </div>
      {report.isPending ? <InlineLoading message="Đang tải…" className="mt-3" /> : null}
      {report.isError ? <p className="mt-3 text-sm text-coral">Không tải được dữ liệu hoạt động.</p> : null}
      {report.data ? <InactiveList items={report.data.inactive.slice(0, 5)} total={report.data.inactiveCount} /> : null}
    </Card>
  )
}
