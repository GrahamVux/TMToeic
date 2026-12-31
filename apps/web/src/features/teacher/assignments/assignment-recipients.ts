import type { ClassSummaryDto } from '@toeic/shared'

export type RecipientMode = 'classes' | 'students' | 'all'

export type AssignmentRecipientsValue = {
  mode: RecipientMode
  classIds: string[]
  studentIds: string[]
}

export function classActiveCount(room: ClassSummaryDto): number {
  return room.activeMemberCount ?? room.memberCount
}

export function defaultRecipientsForClasses(rooms: ClassSummaryDto[]): AssignmentRecipientsValue {
  const openRooms = rooms.filter((r) => !r.closedAt)
  if (openRooms.length === 0) {
    return { mode: 'all', classIds: [], studentIds: [] }
  }
  if (openRooms.length === 1 && classActiveCount(openRooms[0]!) > 0) {
    return { mode: 'classes', classIds: [openRooms[0]!.id], studentIds: [] }
  }
  return { mode: 'classes', classIds: [], studentIds: [] }
}

export function validateRecipients(value: AssignmentRecipientsValue, rooms: ClassSummaryDto[]): string | null {
  if (value.mode === 'classes') {
    if (value.classIds.length === 0) return 'Chọn ít nhất một lớp để giao bài.'
    const byId = new Map(rooms.map((r) => [r.id, r]))
    const total = value.classIds.reduce((sum, id) => {
      const room = byId.get(id)
      return sum + (room ? classActiveCount(room) : 0)
    }, 0)
    if (total === 0) return 'Lớp đã chọn chưa có học viên đang hoạt động.'
    return null
  }
  if (value.mode === 'students') {
    if (value.studentIds.length === 0) return 'Chọn ít nhất một học viên để giao bài.'
    return null
  }
  return null
}

export function toRecipientPayload(value: AssignmentRecipientsValue): { classIds?: string[]; studentIds?: string[] } {
  if (value.mode === 'classes') return { classIds: value.classIds }
  if (value.mode === 'students') return { studentIds: value.studentIds }
  return {}
}

export function summarizeRecipients(
  value: AssignmentRecipientsValue,
  rooms: ClassSummaryDto[],
  totalActiveStudents?: number,
): { badge: string; detail: string } {
  if (value.mode === 'classes') {
    if (value.classIds.length === 0) {
      return { badge: 'Chưa chọn lớp', detail: 'Chọn 1 lớp hoặc tích chọn nhiều lớp để giao bài.' }
    }
    const byId = new Map(rooms.map((r) => [r.id, r]))
    const selected = value.classIds.map((id) => byId.get(id)).filter((r): r is ClassSummaryDto => Boolean(r))
    const total = selected.reduce((sum, r) => sum + classActiveCount(r), 0)
    if (selected.length === 1) {
      return {
        badge: `1 lớp · ${total} HV`,
        detail: `Sẽ giao cho lớp ${selected[0]!.name} (${total} học viên đang hoạt động).`,
      }
    }
    const previewNames = selected.slice(0, 2).map((r) => r.name).join(', ')
    const suffix = selected.length > 2 ? ` và ${selected.length - 2} lớp khác` : ''
    return {
      badge: `${selected.length} lớp · ${total} HV`,
      detail: `Sẽ giao cho ${selected.length} lớp: ${previewNames}${suffix} (${total} học viên).`,
    }
  }

  if (value.mode === 'students') {
    const count = value.studentIds.length
    if (count === 0) {
      return { badge: 'Chưa chọn HV', detail: 'Tìm và tích chọn từng học viên muốn giao bài.' }
    }
    return {
      badge: `${count} học viên`,
      detail: `Sẽ giao cho ${count} học viên đã chọn.`,
    }
  }

  const totalText = typeof totalActiveStudents === 'number' ? `${totalActiveStudents} HV` : 'Toàn bộ'
  return {
    badge: `Tất cả · ${totalText}`,
    detail:
      typeof totalActiveStudents === 'number'
        ? `Sẽ giao cho toàn bộ ${totalActiveStudents} học viên đang hoạt động.`
        : 'Sẽ giao cho toàn bộ học viên đang hoạt động.',
  }
}
