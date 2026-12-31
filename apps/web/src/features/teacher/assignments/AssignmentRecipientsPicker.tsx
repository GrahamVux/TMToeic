import { Badge, Input } from '@/components/ui/Primitives'
import { SelectMenu } from '@/components/ui/SelectMenu'
import { useClasses, useStudentStats, useStudents } from '@/features/teacher/users/users.queries'
import { cn } from '@/lib/cn'
import type { ClassSummaryDto, UserDto } from '@toeic/shared'
import { Check, Layers, Search, UserCheck, Users, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  classActiveCount,
  defaultRecipientsForClasses,
  summarizeRecipients,
  type AssignmentRecipientsValue,
  type RecipientMode,
} from './assignment-recipients'

type PickedStudentInfo = {
  id: string
  fullName: string
  studentCode: string | null
  className: string | null
}

function useDebouncedValue<T>(value: T, ms = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms)
    return () => window.clearTimeout(timer)
  }, [value, ms])
  return debounced
}

export function AssignmentRecipientsPicker({
  value,
  onChange,
  classes,
}: {
  value: AssignmentRecipientsValue
  onChange: (next: AssignmentRecipientsValue) => void
  classes?: ClassSummaryDto[]
}) {
  const classesQuery = useClasses()
  const statsQuery = useStudentStats(true)
  const roomList = useMemo(() => classes ?? classesQuery.data ?? [], [classes, classesQuery.data])
  const openRooms = useMemo(() => roomList.filter((r) => !r.closedAt), [roomList])
  const selectableRooms = useMemo(() => openRooms.filter((r) => classActiveCount(r) > 0), [openRooms])

  const initializedRef = useRef(false)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    if (initializedRef.current) return
    const loaded = classes ?? classesQuery.data
    if (!loaded) return
    initializedRef.current = true
    if (value.classIds.length === 0 && value.studentIds.length === 0 && value.mode === 'classes') {
      onChangeRef.current(defaultRecipientsForClasses(loaded))
    }
  }, [classes, classesQuery.data, value.classIds.length, value.studentIds.length, value.mode])

  // Class mode search
  const [classQuery, setClassQuery] = useState('')
  const filteredRooms = useMemo(() => {
    const q = classQuery.trim().toLowerCase()
    if (!q) return openRooms
    return openRooms.filter((r) => r.name.toLowerCase().includes(q))
  }, [openRooms, classQuery])

  // Individual student mode filters
  const [studentClassFilter, setStudentClassFilter] = useState('')
  const [studentSearch, setStudentSearch] = useState('')
  const debouncedStudentSearch = useDebouncedValue(studentSearch.trim(), 250)
  const [studentCache, setStudentCache] = useState<Record<string, PickedStudentInfo>>({})

  const studentsQuery = useStudents(
    {
      q: debouncedStudentSearch,
      status: 'ACTIVE',
      classId: studentClassFilter,
      page: 1,
      pageSize: 100,
    },
    value.mode === 'students',
  )

  const roster = useMemo(() => studentsQuery.data?.items ?? [], [studentsQuery.data?.items])

  function rememberStudents(items: UserDto[]) {
    setStudentCache((prev) => {
      const next = { ...prev }
      for (const u of items) {
        next[u.id] = { id: u.id, fullName: u.fullName, studentCode: u.studentCode, className: u.className }
      }
      return next
    })
  }

  function setMode(mode: RecipientMode) {
    initializedRef.current = true
    onChange({ ...value, mode })
  }

  function toggleClass(id: string) {
    initializedRef.current = true
    const exists = value.classIds.includes(id)
    const nextIds = exists ? value.classIds.filter((x) => x !== id) : [...value.classIds, id]
    onChange({ ...value, mode: 'classes', classIds: nextIds })
  }

  function selectAllClasses() {
    initializedRef.current = true
    onChange({ ...value, mode: 'classes', classIds: selectableRooms.map((r) => r.id) })
  }

  function clearClasses() {
    initializedRef.current = true
    onChange({ ...value, mode: 'classes', classIds: [] })
  }

  function toggleStudent(u: UserDto) {
    initializedRef.current = true
    rememberStudents([u])
    const exists = value.studentIds.includes(u.id)
    const nextIds = exists ? value.studentIds.filter((x) => x !== u.id) : [...value.studentIds, u.id]
    onChange({ ...value, mode: 'students', studentIds: nextIds })
  }

  function removePickedStudent(id: string) {
    initializedRef.current = true
    onChange({ ...value, mode: 'students', studentIds: value.studentIds.filter((x) => x !== id) })
  }

  function selectFilteredStudents() {
    initializedRef.current = true
    rememberStudents(roster)
    const merged = new Set(value.studentIds)
    for (const u of roster) merged.add(u.id)
    onChange({ ...value, mode: 'students', studentIds: [...merged] })
  }

  function unselectFilteredStudents() {
    initializedRef.current = true
    const removeSet = new Set(roster.map((u) => u.id))
    onChange({ ...value, mode: 'students', studentIds: value.studentIds.filter((id) => !removeSet.has(id)) })
  }

  const allFilteredPicked = roster.length > 0 && roster.every((u) => value.studentIds.includes(u.id))
  const summary = summarizeRecipients(value, roomList, statsQuery.data?.active)

  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-gold/30 bg-paper p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-ink">Đối tượng nhận bài</span>
        <Badge tone={value.mode === 'classes' && value.classIds.length === 0 ? 'paper' : value.mode === 'students' && value.studentIds.length === 0 ? 'paper' : 'teal'} className="normal-case tracking-normal">
          {summary.badge}
        </Badge>
      </div>

      {/* Mode Switch */}
      <div role="group" aria-label="Chế độ chọn người nhận" className="grid grid-cols-3 gap-1 rounded-xl border border-ink/15 bg-cream p-1">
        {(
          [
            { key: 'classes', label: 'Theo lớp', icon: Users },
            { key: 'students', label: 'Chọn cá nhân', icon: UserCheck },
            { key: 'all', label: 'Tất cả HV', icon: Layers },
          ] as const
        ).map((item) => {
          const active = value.mode === item.key
          const Icon = item.icon
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => setMode(item.key)}
              className={cn(
                'flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                active ? 'bg-button text-button-ink' : 'text-ink-soft hover:bg-paper hover:text-ink',
              )}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          )
        })}
      </div>

      {/* Mode 1: By Class (1 or multiple classes) */}
      {value.mode === 'classes' ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-ink-soft">Chọn 1 lớp hoặc tích chọn nhiều lớp</span>
            {selectableRooms.length > 0 ? (
              <div className="flex items-center gap-2">
                {value.classIds.length < selectableRooms.length ? (
                  <button
                    type="button"
                    onClick={selectAllClasses}
                    className="font-semibold text-gold-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                  >
                    Chọn tất cả ({selectableRooms.length} lớp)
                  </button>
                ) : null}
                {value.classIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={clearClasses}
                    className="font-semibold text-ink-soft hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                  >
                    Bỏ chọn
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {openRooms.length > 6 ? (
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-soft" />
              <Input
                type="search"
                aria-label="Tìm tên lớp"
                value={classQuery}
                onChange={(e) => setClassQuery(e.target.value)}
                placeholder="Tìm tên lớp…"
                className="h-9 rounded-lg pl-8 pr-8 text-xs [&::-webkit-search-cancel-button]:hidden"
              />
              {classQuery ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa lớp"
                  onClick={() => setClassQuery('')}
                  className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-ink-soft hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          ) : null}

          {classesQuery.isPending && openRooms.length === 0 ? (
            <p className="py-2 text-xs text-ink-soft">Đang tải danh sách lớp…</p>
          ) : openRooms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gold/40 bg-cream p-3 text-xs text-ink-soft">
              Chưa có lớp đang mở nào. Hãy chuyển sang <strong className="text-ink">Chọn cá nhân</strong> hoặc <strong className="text-ink">Tất cả HV</strong>.
            </div>
          ) : filteredRooms.length === 0 ? (
            <p className="py-2 text-xs text-ink-soft">Không tìm thấy lớp khớp “{classQuery.trim()}”.</p>
          ) : (
            <div className="ux-scroll grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
              {filteredRooms.map((room) => {
                const activeCount = classActiveCount(room)
                const checked = value.classIds.includes(room.id)
                const disabled = activeCount === 0
                return (
                  <button
                    key={room.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={checked}
                    onClick={() => toggleClass(room.id)}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:cursor-not-allowed disabled:opacity-50',
                      checked ? 'border-button bg-button-soft/60 text-ink' : 'border-gold/30 bg-cream text-ink hover:border-button/50',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-4 shrink-0 items-center justify-center rounded border transition',
                          checked ? 'border-button bg-button text-button-ink' : 'border-ink/25 bg-cream',
                        )}
                      >
                        {checked ? <Check className="size-3" strokeWidth={3} /> : null}
                      </span>
                      <span className="truncate text-sm font-semibold">{room.name}</span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-ink-soft tabular-nums">{activeCount} HV</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Mode 2: Individual Students */}
      {value.mode === 'students' ? (
        <div className="space-y-2.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <SelectMenu
              size="sm"
              ariaLabel="Lọc học viên theo lớp"
              value={studentClassFilter}
              highlighted={studentClassFilter !== ''}
              className="sm:w-44"
              options={[
                { value: '', label: 'Tất cả lớp' },
                ...openRooms.map((r) => ({ value: r.id, label: `${r.name} (${classActiveCount(r)})` })),
              ]}
              onChange={setStudentClassFilter}
            />
            <div className="relative flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-soft" />
              <Input
                type="search"
                aria-label="Tìm học viên theo tên hoặc mã"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Tìm tên hoặc mã HV…"
                className="h-9 rounded-lg pl-8 pr-8 text-xs [&::-webkit-search-cancel-button]:hidden"
              />
              {studentSearch ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa học viên"
                  onClick={() => setStudentSearch('')}
                  className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-ink-soft hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          {value.studentIds.length > 0 ? (
            <div className="space-y-1.5 rounded-xl border border-gold/30 bg-cream p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink">Đã chọn ({value.studentIds.length})</span>
                <button
                  type="button"
                  onClick={() => onChange({ ...value, mode: 'students', studentIds: [] })}
                  className="font-semibold text-ink-soft hover:text-ink hover:underline"
                >
                  Bỏ chọn tất cả
                </button>
              </div>
              <div className="ux-scroll flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
                {value.studentIds.map((id) => {
                  const info = studentCache[id]
                  const label = info ? `${info.fullName}${info.studentCode ? ` (${info.studentCode})` : ''}` : id.slice(0, 8)
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => removePickedStudent(id)}
                      className="inline-flex items-center gap-1 rounded-md border border-button/30 bg-button-soft px-2 py-0.5 text-xs font-medium text-ink transition hover:bg-danger-soft hover:text-danger"
                    >
                      <span className="max-w-[11rem] truncate">{label}</span>
                      <X className="size-3 shrink-0" aria-hidden="true" />
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-between text-xs">
            <span className="text-ink-soft tabular-nums">
              {studentsQuery.isPending ? 'Đang tải học viên…' : `${roster.length} học viên đang hiển thị`}
            </span>
            {roster.length > 0 ? (
              <button
                type="button"
                onClick={allFilteredPicked ? unselectFilteredStudents : selectFilteredStudents}
                className="font-semibold text-gold-deep hover:underline"
              >
                {allFilteredPicked ? 'Bỏ chọn danh sách này' : 'Chọn danh sách này'}
              </button>
            ) : null}
          </div>

          <div className="ux-scroll max-h-52 divide-y divide-gold/20 overflow-y-auto rounded-xl border border-gold/30 bg-cream">
            {!studentsQuery.isPending && roster.length === 0 ? (
              <p className="p-4 text-center text-xs text-ink-soft">Không tìm thấy học viên phù hợp.</p>
            ) : (
              roster.map((u) => {
                const checked = value.studentIds.includes(u.id)
                return (
                  <label key={u.id} className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-paper">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <input type="checkbox" checked={checked} onChange={() => toggleStudent(u)} />
                      <span className="truncate font-medium text-ink">{u.fullName}</span>
                      {u.studentCode ? <span className="shrink-0 text-ink-soft tabular-nums">{u.studentCode}</span> : null}
                    </span>
                    <span className="shrink-0 rounded-md bg-paper-2 px-2 py-0.5 text-xs text-ink-soft">
                      {u.className ?? 'Chưa xếp lớp'}
                    </span>
                  </label>
                )
              })
            )}
          </div>
        </div>
      ) : null}

      {/* Mode 3: All Active Students */}
      {value.mode === 'all' ? (
        <div className="rounded-xl border border-gold/30 bg-cream p-3.5 text-xs">
          <p className="font-semibold text-ink">
            Giao cho toàn bộ học viên đang hoạt động
            {typeof statsQuery.data?.active === 'number' ? ` (${statsQuery.data.active} học viên)` : ''}
          </p>
          <p className="mt-1 text-ink-soft">
            Bao gồm toàn bộ học viên ở các lớp bạn phụ trách và học viên chưa xếp lớp.
          </p>
        </div>
      ) : null}

      <p className="text-xs text-ink-soft">{summary.detail}</p>
    </div>
  )
}
