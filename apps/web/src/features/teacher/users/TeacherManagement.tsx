import { AccountAvatar } from '@/components/ui/AccountAvatar'
import { Button, buttonClasses } from '@/components/ui/Button'
import { InlineLoading } from '@/components/ui/LoadingScreen'
import { Modal } from '@/components/ui/Modal'
import { Badge, Card, Input } from '@/components/ui/Primitives'
import { SelectMenu } from '@/components/ui/SelectMenu'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import {
  DEFAULT_NEW_ACCOUNT_PASSWORD,
  FULL_TEACHER_PERMISSIONS,
  type ClassSummaryDto,
  type CredentialsIssuedDto,
  type TeacherPermissions,
  type UserDto,
} from '@toeic/shared'
import { ChevronDown, ChevronRight, ClipboardList, LineChart, UserPlus, X, type LucideIcon } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AccountActions, CredentialsDialog } from './StudentDialogs'
import { useClasses, useCreateStaff, useSetClassTeachers, useTeachers, useUpdateTeacherPermissions } from './users.queries'

type PermissionMeta = {
  key: keyof TeacherPermissions
  label: string
  shortLabel: string
  description: string
  icon: LucideIcon
}

const PERMISSIONS: ReadonlyArray<PermissionMeta> = [
  {
    key: 'createStudents',
    label: 'Tạo & quản lý học viên',
    shortLabel: 'Tạo học viên',
    description: 'Thêm học viên lẻ hoặc từ Excel, cấp lại mật khẩu, khóa tài khoản trong lớp được giao.',
    icon: UserPlus,
  },
  {
    key: 'manageAssignments',
    label: 'Kho đề & giao bài tập',
    shortLabel: 'Giao bài tập',
    description: 'Import đề, tạo và giao bài tập cho lớp.',
    icon: ClipboardList,
  },
  {
    key: 'viewProgress',
    label: 'Xem tiến độ & bài làm',
    shortLabel: 'Xem tiến độ',
    description: 'Xem hồ sơ, kết quả và báo cáo của học viên.',
    icon: LineChart,
  },
]

const EMPTY_PERMISSIONS: TeacherPermissions = {
  createStudents: false,
  manageAssignments: false,
  viewProgress: false,
}

function PermissionSwitch({
  checked,
  onChange,
  disabled = false,
  meta,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  meta: PermissionMeta
}) {
  const Icon = meta.icon
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:cursor-not-allowed disabled:opacity-60',
        checked ? 'border-button/50 bg-button-soft/40' : 'border-gold/35 bg-cream hover:border-gold/60',
      )}
    >
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-full transition-colors',
          checked ? 'bg-teal-soft text-gold-deep' : 'bg-paper-2 text-ink-soft',
        )}
      >
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">{meta.label}</span>
        <span className="mt-0.5 block text-xs text-ink-soft">{meta.description}</span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors',
          checked ? 'bg-button' : 'bg-ink/15',
        )}
      >
        <span
          className={cn(
            'block size-5 rounded-full bg-cream shadow transition-transform',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        />
      </span>
    </button>
  )
}

const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 sm:grid-cols-[minmax(0,1fr)_5rem_6.5rem_1.25rem]'

function PermissionIcons({ permissions }: { permissions: TeacherPermissions }) {
  const granted = PERMISSIONS.filter((p) => permissions[p.key])
  return (
    <div className="flex items-center justify-center gap-1.5">
      {PERMISSIONS.map((meta) => {
        const Icon = meta.icon
        const on = permissions[meta.key]
        return (
          <span
            key={meta.key}
            title={meta.shortLabel + (on ? '' : ' (tắt)')}
            className={cn(on ? 'text-gold-deep' : 'text-ink/20')}
          >
            <Icon className="size-4" aria-hidden="true" />
          </span>
        )
      })}
      <span className="sr-only">
        {granted.length > 0 ? granted.map((p) => p.shortLabel).join(', ') : 'Chưa cấp quyền'}
      </span>
    </div>
  )
}

function StatusDot({ teacher }: { teacher: UserDto }) {
  const [tone, label] =
    teacher.status === 'DISABLED'
      ? ['bg-danger', 'Đã khóa']
      : teacher.mustChangePassword
        ? ['bg-warn', 'Chưa đăng nhập lần đầu']
        : ['bg-olive', 'Hoạt động']

  return (
    <>
      <span className={cn('size-2 shrink-0 rounded-full', tone)} title={label} />
      <span className="sr-only">{label}</span>
    </>
  )
}

function TeacherStatusBadge({ teacher }: { teacher: UserDto }) {
  if (teacher.status === 'DISABLED') {
    return (
      <Badge tone="danger" className="normal-case tracking-normal text-xs">
        Đã khóa
      </Badge>
    )
  }
  if (teacher.mustChangePassword) {
    return (
      <Badge tone="warn" className="normal-case tracking-normal text-xs">
        Chưa đăng nhập lần đầu
      </Badge>
    )
  }
  return (
    <Badge tone="olive" className="normal-case tracking-normal text-xs">
      Hoạt động
    </Badge>
  )
}

export function TeacherAccessPanel({
  open: controlledOpen,
  onOpenChange,
}: {
  open?: boolean
  onOpenChange?: (next: boolean) => void
} = {}) {
  const [internalOpen, setInternalOpen] = useState(false)
  const expanded = controlledOpen ?? internalOpen
  const setExpanded = onOpenChange ?? setInternalOpen
  const teachers = useTeachers(true)
  const rooms = useClasses()
  const create = useCreateStaff()
  const [createOpen, setCreateOpen] = useState(false)
  const [issued, setIssued] = useState<CredentialsIssuedDto | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [form, setForm] = useState({
    username: '',
    fullName: '',
    ...EMPTY_PERMISSIONS,
  })
  const [formError, setFormError] = useState<string | null>(null)

  const items = useMemo(() => teachers.data?.items ?? [], [teachers.data?.items])
  const roomList = useMemo(() => rooms.data ?? [], [rooms.data])

  const classCountByTeacher = useMemo(() => {
    const map = new Map<string, number>()
    for (const room of roomList) {
      for (const t of room.teachers) {
        map.set(t.id, (map.get(t.id) ?? 0) + 1)
      }
    }
    return map
  }, [roomList])

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (t) => t.fullName.toLowerCase().includes(q) || t.username.toLowerCase().includes(q),
    )
  }, [items, query])

  const selectedTeacher = selectedId ? (items.find((t) => t.id === selectedId) ?? null) : null

  async function submit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    try {
      const res = await create.mutateAsync({
        username: form.username,
        fullName: form.fullName,
        role: 'TEACHER',
        permissions: {
          createStudents: form.createStudents,
          manageAssignments: form.manageAssignments,
          viewProgress: form.viewProgress,
        },
      })
      setCreateOpen(false)
      setForm({ username: '', fullName: '', ...EMPTY_PERMISSIONS })
      setIssued(res)
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Không tạo được tài khoản giáo viên.')
    }
  }

  return (
    <Card id="tai-khoan-giao-vien" className="scroll-mt-24 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="flex flex-1 cursor-pointer items-center gap-2.5 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
        >
          <ChevronDown className={cn('size-5 shrink-0 text-ink-soft transition-transform duration-200', expanded && 'rotate-180')} />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="serif text-2xl">Giáo viên</h2>
              <span className="rounded-full bg-paper-2 px-2.5 py-0.5 text-xs font-semibold text-ink-soft tabular-nums">
                {items.length}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-soft">Bấm vào giáo viên để chỉnh quyền và lớp phụ trách.</p>
          </div>
        </button>
        <Button onClick={() => setCreateOpen(true)}>+ Thêm giáo viên</Button>
      </div>

      {expanded ? (
        <>
          {teachers.isPending ? <InlineLoading message="Đang tải…" className="mt-4" /> : null}
          {teachers.isError ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2.5 text-sm text-danger" role="alert">
              <span>Không tải được danh sách giáo viên.</span>
              <Button type="button" variant="paper" onClick={() => void teachers.refetch()}>Thử lại</Button>
            </div>
          ) : null}
          {!teachers.isPending && !teachers.isError && items.length === 0 ? (
            <p className="mt-4 rounded-xl bg-paper px-4 py-3 text-sm text-ink-soft">Chưa có tài khoản giáo viên nào.</p>
          ) : null}

          {items.length > 5 ? (
            <div className="mt-4">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm giáo viên theo tên hoặc tên đăng nhập…"
                aria-label="Tìm giáo viên"
                className="sm:max-w-xs"
              />
            </div>
          ) : null}

          {filteredItems.length > 0 ? (
            <>
              <div className={cn(ROW_GRID, 'mt-4 hidden px-3 pb-2 text-[11px] font-semibold tracking-wide text-ink-soft uppercase sm:grid')}>
                <span>Giáo viên</span>
                <span className="text-center">Lớp</span>
                <span className="text-center">Quyền</span>
                <span />
              </div>
              <ul className="mt-4 divide-y divide-gold/20 overflow-hidden rounded-xl border border-gold/30 sm:mt-0">
                {filteredItems.map((teacher) => {
                  const classCount = classCountByTeacher.get(teacher.id) ?? 0
                  return (
                    <li key={teacher.id}>
                      <button
                        type="button"
                        aria-label={`Xem chi tiết ${teacher.fullName}`}
                        onClick={() => setSelectedId(teacher.id)}
                        className={cn(
                          ROW_GRID,
                          'w-full cursor-pointer px-3 py-2.5 text-left transition-colors hover:bg-row-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-button/50',
                          teacher.status === 'DISABLED' && 'opacity-60',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <AccountAvatar name={teacher.fullName} url={teacher.avatarUrl} frameId={teacher.avatarFrame} className="size-9 shrink-0 text-xs" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <StatusDot teacher={teacher} />
                              <span className="truncate text-sm font-semibold text-ink">{teacher.fullName}</span>
                            </div>
                            <p className="truncate text-xs text-ink-soft">@{teacher.username}</p>
                          </div>
                        </div>

                        <span className={cn('hidden text-center text-sm tabular-nums sm:block', classCount === 0 && 'text-ink-soft')}>
                          {classCount > 0 ? classCount : '—'}
                        </span>

                        <PermissionIcons permissions={teacher.permissions} />

                        <ChevronRight className="size-4 text-ink-soft" aria-hidden="true" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          ) : items.length > 0 ? (
            <p className="mt-4 rounded-xl bg-paper px-4 py-3 text-sm text-ink-soft">Không có giáo viên nào khớp từ khóa.</p>
          ) : null}
        </>
      ) : null}

      {selectedTeacher ? (
        <TeacherDetailDialog
          key={selectedTeacher.id}
          teacher={selectedTeacher}
          rooms={roomList}
          onClose={() => setSelectedId(null)}
        />
      ) : null}

      {createOpen ? (
        <Modal wide title="Thêm giáo viên" dismissible={!create.isPending} onClose={() => !create.isPending && setCreateOpen(false)}>
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <p className="text-sm text-ink-soft">
              Mật khẩu mặc định là <span className="font-mono font-semibold">{DEFAULT_NEW_ACCOUNT_PASSWORD}</span>. Lần đăng nhập đầu tiên giáo viên phải đổi mật khẩu.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium" htmlFor="teacher-name">Họ và tên</label>
                <Input id="teacher-name" className="mt-1" value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} required />
              </div>
              <div>
                <label className="text-sm font-medium" htmlFor="teacher-user">Tên đăng nhập</label>
                <Input id="teacher-user" className="mt-1" value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))} required />
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold tracking-wide text-ink-soft uppercase">Quyền hạn</p>
              <div className="space-y-2">
                {PERMISSIONS.map((meta) => (
                  <PermissionSwitch
                    key={meta.key}
                    meta={meta}
                    checked={form[meta.key]}
                    disabled={create.isPending}
                    onChange={(next) => setForm((f) => ({ ...f, [meta.key]: next }))}
                  />
                ))}
              </div>
            </div>
            {formError ? <p role="alert" className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p> : null}
            <div className="flex justify-end gap-3 pt-1">
              <Button type="button" variant="ghost" disabled={create.isPending} onClick={() => setCreateOpen(false)}>Hủy</Button>
              <Button type="submit" loading={create.isPending}>{create.isPending ? 'Đang tạo…' : 'Tạo tài khoản'}</Button>
            </div>
          </form>
        </Modal>
      ) : null}

      {issued ? <CredentialsDialog issued={issued} title="Đã tạo tài khoản giáo viên" onClose={() => setIssued(null)} /> : null}
    </Card>
  )
}

function TeacherDetailDialog({
  teacher,
  rooms,
  onClose,
}: {
  teacher: UserDto
  rooms: ClassSummaryDto[]
  onClose: () => void
}) {
  const updatePerms = useUpdateTeacherPermissions()
  const setClassTeachers = useSetClassTeachers()

  const [draft, setDraft] = useState<TeacherPermissions>(teacher.permissions)
  const [permSaved, setPermSaved] = useState(false)
  const [permError, setPermError] = useState<string | null>(null)
  const [assignClassId, setAssignClassId] = useState('')
  const [classError, setClassError] = useState<string | null>(null)

  const dirty =
    draft.createStudents !== teacher.permissions.createStudents ||
    draft.manageAssignments !== teacher.permissions.manageAssignments ||
    draft.viewProgress !== teacher.permissions.viewProgress

  const assignedRooms = rooms.filter((r) => r.teachers.some((t) => t.id === teacher.id))
  const availableRooms = rooms.filter((r) => !r.closedAt && !r.teachers.some((t) => t.id === teacher.id))
  const busy = updatePerms.isPending || setClassTeachers.isPending

  async function savePermissions() {
    setPermError(null)
    setPermSaved(false)
    try {
      await updatePerms.mutateAsync({ id: teacher.id, permissions: draft })
      setPermSaved(true)
    } catch (err) {
      setPermError(err instanceof ApiError ? err.message : 'Không cập nhật được quyền hạn.')
    }
  }

  async function removeFromClass(room: ClassSummaryDto) {
    setClassError(null)
    try {
      await setClassTeachers.mutateAsync({
        classId: room.id,
        teacherIds: room.teachers.map((t) => t.id).filter((id) => id !== teacher.id),
      })
    } catch (err) {
      setClassError(err instanceof ApiError ? err.message : 'Không gỡ giáo viên khỏi lớp được.')
    }
  }

  async function addToClass() {
    const room = availableRooms.find((r) => r.id === assignClassId)
    if (!room) return
    setClassError(null)
    try {
      await setClassTeachers.mutateAsync({
        classId: room.id,
        teacherIds: [...room.teachers.map((t) => t.id), teacher.id],
      })
      setAssignClassId('')
    } catch (err) {
      setClassError(err instanceof ApiError ? err.message : 'Không gán lớp cho giáo viên được.')
    }
  }

  return (
    <Modal wide title={teacher.fullName} dismissible={!busy} onClose={() => !busy && onClose()}>
      <div className="space-y-6">
        <section>
          <h3 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">Thông tin</h3>
          <div className="mt-2.5 flex flex-wrap items-center gap-3.5">
            <AccountAvatar name={teacher.fullName} url={teacher.avatarUrl} frameId={teacher.avatarFrame} className="size-14 shrink-0 text-base" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-semibold text-ink">{teacher.fullName}</p>
                <TeacherStatusBadge teacher={teacher} />
              </div>
              <p className="text-sm text-ink-soft">@{teacher.username}</p>
            </div>
          </div>
          <dl className="mt-3 grid gap-3 rounded-xl bg-paper p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-ink-soft">Tên đăng nhập</dt>
              <dd className="mt-0.5 font-mono font-medium text-ink">{teacher.username}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-soft">Email</dt>
              <dd className="mt-0.5 text-ink">{teacher.email ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-soft">Số điện thoại</dt>
              <dd className="mt-0.5 text-ink">{teacher.phone ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-soft">Ngày tạo</dt>
              <dd className="mt-0.5 text-ink tabular-nums">{new Date(teacher.createdAt).toLocaleDateString('vi-VN')}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-ink-soft">Đăng nhập gần nhất</dt>
              <dd className="mt-0.5 text-ink tabular-nums">
                {teacher.lastLoginAt ? new Date(teacher.lastLoginAt).toLocaleString('vi-VN') : 'Chưa đăng nhập'}
              </dd>
            </div>
          </dl>
        </section>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">Quyền hạn</h3>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                disabled={updatePerms.isPending}
                onClick={() => {
                  setDraft({ ...FULL_TEACHER_PERMISSIONS })
                  setPermSaved(false)
                }}
                className="font-semibold text-gold-deep hover:underline disabled:opacity-50"
              >
                Bật tất cả
              </button>
              <span className="text-gold/50" aria-hidden="true">·</span>
              <button
                type="button"
                disabled={updatePerms.isPending}
                onClick={() => {
                  setDraft({ ...EMPTY_PERMISSIONS })
                  setPermSaved(false)
                }}
                className="font-semibold text-ink-soft hover:text-ink hover:underline disabled:opacity-50"
              >
                Tắt tất cả
              </button>
            </div>
          </div>

          <div className="mt-2.5 space-y-2">
            {PERMISSIONS.map((meta) => (
              <PermissionSwitch
                key={meta.key}
                meta={meta}
                checked={draft[meta.key]}
                disabled={updatePerms.isPending}
                onChange={(next) => {
                  setDraft((prev) => ({ ...prev, [meta.key]: next }))
                  setPermSaved(false)
                }}
              />
            ))}
          </div>

          {permError ? (
            <p role="alert" className="mt-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
              {permError}
            </p>
          ) : null}

          {dirty || permSaved ? (
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              {permSaved && !dirty ? <span className="text-xs font-semibold text-olive">Đã lưu ✓</span> : null}
              {dirty ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    className="px-3 py-1.5 text-xs"
                    disabled={updatePerms.isPending}
                    onClick={() => {
                      setDraft(teacher.permissions)
                      setPermError(null)
                    }}
                  >
                    Hoàn tác
                  </Button>
                  <Button
                    type="button"
                    variant="gold"
                    className="px-3.5 py-1.5 text-xs"
                    loading={updatePerms.isPending}
                    onClick={() => void savePermissions()}
                  >
                    {updatePerms.isPending ? 'Đang lưu…' : 'Lưu quyền'}
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </section>

        <section>
          <h3 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">Lớp đang phụ trách</h3>
          {assignedRooms.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {assignedRooms.map((room) => (
                <div
                  key={room.id}
                  className="flex items-center gap-2 rounded-xl border border-gold/35 bg-paper px-3 py-1.5 text-sm"
                >
                  <span className="font-semibold text-ink">{room.name}</span>
                  {room.closedAt ? (
                    <Badge tone="danger" className="normal-case tracking-normal text-xs">
                      Đã đóng
                    </Badge>
                  ) : null}
                  <span className="text-xs text-ink-soft tabular-nums">{room.memberCount} học viên</span>
                  <button
                    type="button"
                    disabled={setClassTeachers.isPending}
                    aria-label={`Bỏ ${teacher.fullName} khỏi lớp ${room.name}`}
                    onClick={() => void removeFromClass(room)}
                    className="ml-0.5 flex size-6 items-center justify-center rounded-full text-ink-soft transition hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:opacity-50"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2.5 rounded-xl bg-paper px-3.5 py-2.5 text-sm text-ink-soft">
              Chưa phụ trách lớp nào. Giáo viên chỉ thấy học viên của lớp được giao.
            </p>
          )}

          {availableRooms.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <SelectMenu
                size="sm"
                ariaLabel="Chọn lớp để gán cho giáo viên"
                placeholder="Chọn lớp để gán…"
                value={assignClassId}
                options={availableRooms.map((r) => ({ value: r.id, label: r.name }))}
                buttonClassName="min-w-[12rem]"
                onChange={setAssignClassId}
              />
              <Button
                type="button"
                variant="paper"
                className="h-9 px-3.5 py-1 text-xs"
                loading={setClassTeachers.isPending}
                disabled={!assignClassId}
                onClick={() => void addToClass()}
              >
                {setClassTeachers.isPending ? 'Đang gán…' : 'Gán lớp'}
              </Button>
            </div>
          ) : null}

          {classError ? (
            <p role="alert" className="mt-2.5 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
              {classError}
            </p>
          ) : null}
        </section>

        <section>
          <h3 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">Tác vụ</h3>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <AccountActions user={teacher} />
            <Link to="/admin/view-as" className={buttonClasses('navy')}>
              Xem như giáo viên
            </Link>
          </div>
        </section>

        <div className="flex justify-end border-t border-gold/25 pt-4">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </Modal>
  )
}
