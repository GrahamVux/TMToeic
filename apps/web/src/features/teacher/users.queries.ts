import { api, apiDownload } from '@/lib/api'
import type { ClassSummaryDto, CreateClassInput, CreateStaffInput, CreateStudentInput, CredentialsIssuedDto, Paginated, SortDir, StudentStatsDto, TeacherPermissions, UserDto, UserSortField, UserStatus } from '@toeic/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export type StudentFilters = {
  q: string
  status: UserStatus | ''
  pendingFirstLogin?: 'true' | ''
  classId: string
  sortBy?: UserSortField
  sortDir?: SortDir
  page: number
  pageSize: number
}

const keys = {
  all: ['users'] as const,
  list: (f: StudentFilters) => ['users', 'list', f] as const,
  detail: (id: string) => ['users', 'detail', id] as const,
  stats: (classId: string) => ['users', 'stats', classId] as const,
}

export function useStudents(filters: StudentFilters, enabled = true) {
  return useQuery({
    queryKey: keys.list(filters),
    enabled,
    queryFn: () => {
      const p = new URLSearchParams({ role: 'STUDENT', page: String(filters.page), pageSize: String(filters.pageSize) })
      if (filters.q) p.set('q', filters.q)
      if (filters.status) p.set('status', filters.status)
      if (filters.pendingFirstLogin) p.set('pendingFirstLogin', filters.pendingFirstLogin)
      if (filters.classId) p.set('classId', filters.classId)
      if (filters.sortBy) p.set('sortBy', filters.sortBy)
      if (filters.sortDir) p.set('sortDir', filters.sortDir)
      return api<Paginated<UserDto>>(`/users?${p}`)
    },
    placeholderData: (prev) => prev,
  })
}

export function useStudentStats(enabled = true, classId = '') {
  return useQuery({
    queryKey: keys.stats(classId),
    queryFn: () => api<StudentStatsDto>(`/users/stats/students${classId ? `?classId=${encodeURIComponent(classId)}` : ''}`),
    enabled,
  })
}

export function useUser(id: string | undefined) {
  return useQuery({ queryKey: keys.detail(id ?? ''), queryFn: () => api<UserDto>(`/users/${id}`), enabled: !!id })
}

function useInvalidateUsers() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: keys.all })
}

export function useTeachers(enabled = true) {
  return useQuery({
    queryKey: ['users', 'teachers'] as const,
    queryFn: () => api<Paginated<UserDto>>('/users?role=TEACHER&pageSize=100'),
    enabled,
  })
}

export function useCreateStaff() {
  const invalidate = useInvalidateUsers()
  return useMutation({
    mutationFn: (input: CreateStaffInput) => api<CredentialsIssuedDto>('/users/staff', { method: 'POST', body: input }),
    onSuccess: invalidate,
  })
}

export function useUpdateTeacherPermissions() {
  const invalidate = useInvalidateUsers()
  return useMutation({
    mutationFn: ({ id, permissions }: { id: string; permissions: TeacherPermissions }) =>
      api<UserDto>(`/users/${id}/permissions`, { method: 'PATCH', body: { permissions } }),
    onSuccess: invalidate,
  })
}

export function useImportStudents() {
  const invalidate = useInvalidateUsers()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, classId }: { file: File; classId: string }) => {
      const result = await apiDownload(`/users/students/import?classId=${encodeURIComponent(classId)}`, file, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      const url = URL.createObjectURL(result.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = result.filename
      link.click()
      URL.revokeObjectURL(url)
      return {
        created: Number(result.headers.get('x-students-created') ?? 0),
        skipped: Number(result.headers.get('x-students-skipped') ?? 0),
      }
    },
    onSuccess: () => {
      invalidate()
      void qc.invalidateQueries({ queryKey: ['classes'] })
    },
  })
}

export function useCreateStudent() {
  const invalidate = useInvalidateUsers()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateStudentInput) => api<CredentialsIssuedDto>('/users/students', { method: 'POST', body: input }),
    onSuccess: () => {
      invalidate()
      void qc.invalidateQueries({ queryKey: ['classes'] })
    },
  })
}

export function useResetPassword() {
  const invalidate = useInvalidateUsers()
  return useMutation({
    mutationFn: (id: string) => api<CredentialsIssuedDto>(`/users/${id}/reset-password`, { method: 'POST' }),
    onSuccess: invalidate,
  })
}

export function useClasses() {
  return useQuery({ queryKey: ['classes'] as const, queryFn: () => api<ClassSummaryDto[]>('/classes') })
}

export function useCreateClass() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateClassInput) => api<ClassSummaryDto>('/classes', { method: 'POST', body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['classes'] })
    },
  })
}

export function useSetClassTeachers() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ classId, teacherIds }: { classId: string; teacherIds: string[] }) =>
      api<ClassSummaryDto>(`/classes/${classId}/teachers`, { method: 'PUT', body: { teacherIds } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['classes'] })
    },
  })
}

export function useSetClassClosed() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ classId, closed }: { classId: string; closed: boolean }) =>
      api<ClassSummaryDto>(`/classes/${classId}/close`, { method: 'POST', body: { closed } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['classes'] })
      void qc.invalidateQueries({ queryKey: ['reports', 'honor'] })
    },
  })
}

export function useDeleteClass() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (classId: string) => api<{ ok: boolean }>(`/classes/${classId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['classes'] })
      void qc.invalidateQueries({ queryKey: ['reports', 'honor'] })
      void qc.invalidateQueries({ queryKey: ['users'] })
    },
  })
}

export function useAssignClass() {
  const invalidate = useInvalidateUsers()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { userId: string; classId: string }) => api<{ ok: boolean }>('/classes/members', { method: 'PUT', body: input }),
    onSuccess: () => {
      invalidate()
      void qc.invalidateQueries({ queryKey: ['classes'] })
    },
  })
}

export function useSetUserStatus() {
  const invalidate = useInvalidateUsers()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: UserStatus }) =>
      api<UserDto>(`/users/${id}/${status === 'DISABLED' ? 'disable' : 'enable'}`, { method: 'POST' }),
    onSuccess: invalidate,
  })
}

export function useBulkSetUserStatus() {
  const invalidate = useInvalidateUsers()
  return useMutation({
    mutationFn: (input: { userIds: string[]; status: UserStatus }) =>
      api<{ updated: number }>('/users/bulk/status', { method: 'POST', body: input }),
    onSuccess: invalidate,
  })
}

export function useBulkAssignClass() {
  const invalidate = useInvalidateUsers()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { userIds: string[]; classId: string }) =>
      api<{ updated: number }>('/classes/members/bulk', { method: 'PUT', body: input }),
    onSuccess: () => {
      invalidate()
      void qc.invalidateQueries({ queryKey: ['classes'] })
    },
  })
}

export function exportStudentsUrl(filters: Omit<StudentFilters, 'page' | 'pageSize'>): string {
  const p = new URLSearchParams()
  if (filters.q) p.set('q', filters.q)
  if (filters.status) p.set('status', filters.status)
  if (filters.pendingFirstLogin) p.set('pendingFirstLogin', filters.pendingFirstLogin)
  if (filters.classId) p.set('classId', filters.classId)
  if (filters.sortBy) p.set('sortBy', filters.sortBy)
  if (filters.sortDir) p.set('sortDir', filters.sortDir)
  const qs = p.toString()
  return qs ? `/users/students/export?${qs}` : '/users/students/export'
}
