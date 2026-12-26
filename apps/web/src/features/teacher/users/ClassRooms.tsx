import { Button } from '@/components/ui/Button'
import { InlineLoading } from '@/components/ui/LoadingScreen'
import { Modal } from '@/components/ui/Modal'
import { Card, Input } from '@/components/ui/Primitives'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import type { ClassSummaryDto } from '@toeic/shared'
import { Check, ChevronDown, Search } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AddStudentActions } from './StudentDialogs'
import { useAssignClass, useClasses, useCreateClass, useDeleteClass, useSetClassClosed, useSetClassTeachers, useTeachers } from './users.queries'

export function CreateClassButton() {
  const create = useCreateClass()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    try {
      await create.mutateAsync({ name })
      setName('')
      setOpen(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không tạo được lớp.')
    }
  }

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>+ Tạo lớp</Button>
      {open ? (
        <Modal title="Tạo lớp" dismissible={!create.isPending} onClose={() => !create.isPending && setOpen(false)}>
          <form onSubmit={(event) => void submit(event)} className="space-y-3">
            <p className="text-sm text-ink-soft">Đặt tên lớp, rồi chọn lớp đó ở thanh lọc để gán giáo viên và thêm học viên.</p>
            <div>
              <label className="text-sm font-medium" htmlFor="class-name">Tên lớp</label>
              <Input id="class-name" className="mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: K42 - TOEIC 850+" required minLength={2} autoFocus />
            </div>
            {error ? <p role="alert" className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="ghost" disabled={create.isPending} onClick={() => setOpen(false)}>Hủy</Button>
              <Button type="submit" loading={create.isPending} disabled={name.trim().length < 2}>{create.isPending ? 'Đang tạo…' : 'Tạo lớp'}</Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  )
}

/** Searchable class dropdown: immediately shows all available classes on click and filters by name. */
export function ClassFilterCombobox({
  rooms,
  selectedId,
  onSelect,
  className,
}: {
  rooms: ClassSummaryDto[]
  selectedId: string
  onSelect: (id: string) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const selected = rooms.find((room) => room.id === selectedId) ?? null
  const needle = query.trim().toLowerCase()
  const filtered = needle ? rooms.filter((room) => room.name.toLowerCase().includes(needle)) : rooms

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
        setQuery('')
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function pick(id: string) {
    onSelect(id)
    setOpen(false)
    setQuery('')
  }

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex h-10 min-w-[200px] max-w-[260px] items-center justify-between gap-2 rounded-xl border bg-cream px-3 text-left text-sm text-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
          selected ? 'border-button font-semibold' : 'border-ink/15 hover:border-button/60',
        )}
      >
        <span className="truncate">
          {selected ? `${selected.name}${selected.closedAt ? ' (đã đóng)' : ''}` : `Tất cả lớp (${rooms.length})`}
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-ink-soft transition-transform', open && 'rotate-180')} />
      </button>

      {open ? (
        <div className="absolute top-full left-0 z-40 mt-2 w-72 overflow-hidden rounded-2xl border border-gold/35 bg-cream shadow-[0_16px_40px_rgba(15,23,42,0.18)]">
          <div className="flex items-center gap-2 border-b border-gold/25 px-3 py-2">
            <Search className="size-4 shrink-0 text-ink-soft" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên lớp…"
              aria-label="Tìm lớp"
              className="h-8 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink/55"
            />
          </div>
          <ul role="listbox" className="max-h-64 overflow-y-auto p-1.5 text-sm">
            <li>
              <button
                type="button"
                role="option"
                aria-selected={!selectedId}
                onClick={() => pick('')}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition',
                  !selectedId ? 'bg-button-soft font-semibold text-ink' : 'text-ink hover:bg-paper',
                )}
              >
                <span>Tất cả lớp</span>
                {!selectedId ? <Check className="size-4 text-button" /> : null}
              </button>
            </li>
            {filtered.length === 0 ? (
              <li className="px-3 py-3 text-center text-xs text-ink-soft">Không có lớp khớp “{query.trim()}”.</li>
            ) : (
              filtered.map((room) => {
                const active = room.id === selectedId
                return (
                  <li key={room.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => pick(room.id)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition',
                        active ? 'bg-button-soft font-semibold text-ink' : 'text-ink hover:bg-paper',
                      )}
                    >
                      <span className="min-w-0 truncate">
                        {room.name}
                        {room.closedAt ? <span className="ml-1.5 text-xs text-danger">(đã đóng)</span> : null}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-soft tabular-nums">
                        {room.memberCount} HV
                        {active ? <Check className="size-4 text-button" /> : null}
                      </span>
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** Compact contextual action bar shown directly above the student table when a specific class is selected. */
export function SelectedClassBar({
  room,
  isAdmin,
  canCreate,
}: {
  room: ClassSummaryDto
  isAdmin: boolean
  canCreate: boolean
}) {
  const setClosed = useSetClassClosed()
  const remove = useDeleteClass()
  const [editingTeachers, setEditingTeachers] = useState(false)
  const [pendingAction, setPendingAction] = useState<'close' | 'delete' | null>(null)
  const [error, setError] = useState<string | null>(null)

  function confirmAction() {
    if (!pendingAction) return
    const action = pendingAction
    const nextClosed = !room.closedAt
    setError(null)
    const task = action === 'delete' ? remove.mutateAsync(room.id) : setClosed.mutateAsync({ classId: room.id, closed: nextClosed })
    void task.then(
      () => setPendingAction(null),
      (err: unknown) => {
        setPendingAction(null)
        setError(err instanceof ApiError ? err.message : action === 'delete' ? 'Không xóa được lớp.' : 'Không đổi được trạng thái lớp.')
      },
    )
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="serif text-xl">{room.name}</h2>
            <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', room.closedAt ? 'border border-danger/25 bg-danger-soft text-danger' : 'bg-teal-soft text-gold-deep')}>
              {room.closedAt ? 'Đã đóng' : 'Đang mở'}
            </span>
            <span className="text-xs text-ink-soft tabular-nums">
              {room.memberCount} học viên · {room.teachers.length} giáo viên
            </span>
          </div>
          {room.teachers.length > 0 ? (
            <p className="mt-1 text-xs text-ink-soft">
              Giáo viên: {room.teachers.map((t) => t.fullName).join(', ')}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {room.closedAt ? (
            <span className="text-xs text-ink-soft">Lớp đã đóng — không thêm học viên.</span>
          ) : canCreate ? (
            <AddStudentActions classId={room.id} className={room.name} prominent />
          ) : null}
          {isAdmin ? (
            <>
              <Button type="button" variant="paper" className="px-3 py-1.5 text-xs" onClick={() => setEditingTeachers((v) => !v)}>
                {editingTeachers ? 'Xong' : 'Sửa giáo viên'}
              </Button>
              <Button type="button" variant="paper" className="px-3 py-1.5 text-xs" disabled={setClosed.isPending || remove.isPending} onClick={() => setPendingAction('close')}>
                {room.closedAt ? 'Mở lại lớp' : 'Đóng lớp'}
              </Button>
              <Button type="button" variant="danger" className="px-3 py-1.5 text-xs" disabled={setClosed.isPending || remove.isPending} onClick={() => setPendingAction('delete')}>
                Xóa lớp
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {isAdmin && editingTeachers ? <ClassTeachersEditor room={room} /> : null}

      {error ? (
        <p role="alert" className="mt-3 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}

      {pendingAction ? (
        <Modal
          title={pendingAction === 'delete' ? `Xóa lớp ${room.name}?` : room.closedAt ? `Mở lại lớp ${room.name}?` : `Đóng lớp ${room.name}?`}
          dismissible={!setClosed.isPending && !remove.isPending}
          onClose={() => {
            if (!setClosed.isPending && !remove.isPending) setPendingAction(null)
          }}
        >
          <p className="text-sm text-ink-soft">
            {pendingAction === 'delete'
              ? 'Tài khoản học viên và bài làm được giữ nguyên; học viên chỉ rời khỏi lớp này để bạn xếp sang lớp khác.'
              : room.closedAt
                ? 'Lớp sẽ nhận lại học viên mới và xuất hiện lại trên bảng xếp hạng.'
                : 'Lớp đã đóng sẽ không thêm học viên mới. Học viên cũ vẫn xem được bài làm của mình.'}
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <Button type="button" variant="ghost" disabled={setClosed.isPending || remove.isPending} onClick={() => setPendingAction(null)}>Hủy</Button>
            <Button type="button" variant={pendingAction === 'delete' ? 'danger' : 'gold'} loading={setClosed.isPending || remove.isPending} onClick={confirmAction}>
              {setClosed.isPending || remove.isPending ? 'Đang xử lý…' : 'Xác nhận'}
            </Button>
          </div>
        </Modal>
      ) : null}
    </Card>
  )
}

/** Mounted only for ADMIN so non-admin teachers never trigger GET /users?role=TEACHER. */
function ClassTeachersEditor({ room }: { room: ClassSummaryDto }) {
  const teachers = useTeachers(true)
  const setTeachers = useSetClassTeachers()
  const roster = teachers.data?.items ?? []

  function toggleTeacher(teacherId: string, on: boolean) {
    const current = room.teachers.map((teacher) => teacher.id)
    const teacherIds = on ? [...current, teacherId] : current.filter((id) => id !== teacherId)
    void setTeachers.mutate({ classId: room.id, teacherIds })
  }

  if (teachers.isPending) return <InlineLoading size="xs" message="Đang tải danh sách giáo viên…" className="mt-3" />
  if (roster.length === 0) {
    return <p className="mt-3 text-xs text-ink-soft">Chưa có tài khoản giáo viên. Tạo ở mục Giáo viên bên dưới.</p>
  }

  return (
    <div className="mt-3 flex flex-wrap gap-2 border-t border-gold/25 pt-3">
      {roster.map((teacher) => (
        <label key={teacher.id} className="flex cursor-pointer items-center gap-2 rounded-full bg-paper px-3 py-1.5 text-xs">
          <input
            type="checkbox"
            checked={room.teachers.some((item) => item.id === teacher.id)}
            disabled={setTeachers.isPending}
            onChange={(event) => toggleTeacher(teacher.id, event.target.checked)}
          />
          {teacher.fullName}
        </label>
      ))}
    </div>
  )
}

export function ClassSelect({ userId, classId, className }: { userId: string; classId: string | null; className?: string }) {
  const classes = useClasses()
  const assign = useAssignClass()
  return (
    <select
      className={cn(
        'min-h-9 max-w-44 rounded-lg border border-gold/40 bg-cream px-2 py-1 text-xs outline-none focus-visible:border-button focus-visible:ring-2 focus-visible:ring-button/50',
        className,
      )}
      aria-label="Lớp của học viên"
      value={classId ?? ''}
      disabled={assign.isPending}
      onChange={(event) => {
        if (!event.target.value) return
        void assign.mutate({ userId, classId: event.target.value })
      }}
    >
      <option value="" disabled>
        Chưa xếp lớp
      </option>
      {(classes.data ?? [])
        .filter((room) => !room.closedAt || room.id === classId)
        .map((room) => (
          <option key={room.id} value={room.id} disabled={Boolean(room.closedAt)}>
            {room.closedAt ? `${room.name} (đã đóng)` : room.name}
          </option>
        ))}
    </select>
  )
}
