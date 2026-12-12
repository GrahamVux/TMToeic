import { api } from '@/lib/api'
import type { AttemptSummaryDto, ClassReportDto, ExamAnalysisDto, ExamPartDetailDto, ExamReportDto, StaffHonorDto, StudentProgressDto } from '@toeic/shared'
import { useQuery } from '@tanstack/react-query'

export function useMyProgress() {
  return useQuery({ queryKey: ['me', 'progress'], queryFn: () => api<StudentProgressDto>('/me/progress'), refetchOnMount: 'always' })
}

/** Teacher/admin view of one student. */
export function useStudentProgress(id: string | undefined) {
  return useQuery({ queryKey: ['students', id, 'progress'], queryFn: () => api<StudentProgressDto>(`/students/${id}/progress`), enabled: !!id })
}

export function useStudentAttempts(id: string | undefined) {
  return useQuery({
    queryKey: ['students', id, 'attempts'],
    queryFn: () => api<AttemptSummaryDto[]>(`/students/${id}/attempts`),
    enabled: !!id,
  })
}

export function useClassReport() {
  return useQuery({ queryKey: ['reports', 'class'], queryFn: () => api<ClassReportDto>('/reports/class'), refetchOnMount: 'always' })
}

export function useExamReport() {
  return useQuery({ queryKey: ['reports', 'exams'], queryFn: () => api<ExamReportDto>('/reports/exams'), refetchOnMount: 'always' })
}

export function useExamPartDetail(examId: string, partCode: string, enabled: boolean) {
  return useQuery({
    queryKey: ['reports', 'exams', examId, 'parts', partCode],
    queryFn: () => api<ExamPartDetailDto>(`/reports/exams/${examId}/parts/${encodeURIComponent(partCode)}`),
    enabled,
  })
}

export function useExamAnalysis(examId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['reports', 'exams', examId, 'analysis'],
    queryFn: () => api<ExamAnalysisDto>(`/reports/exams/${examId}/analysis`),
    enabled,
  })
}

export function useStaffHonor() {
  return useQuery({ queryKey: ['reports', 'honor'], queryFn: () => api<StaffHonorDto>('/reports/honor'), refetchOnMount: 'always' })
}
