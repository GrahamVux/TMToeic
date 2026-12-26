import { AuthProvider, useAuth } from '@/app/AuthContext'
import { AdminShell, StudentShell } from '@/components/layout/Shell'
import { ViewAsBanner } from '@/components/layout/ViewAsBanner'
import { LoadingScreen, PageLoading } from '@/components/ui/LoadingScreen'
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { NotFoundPage, RouteErrorBoundary, SystemErrorPage } from '@/features/errors/ErrorPages'
import { SiteSettingsProvider, useStudyBackdrop, useThemeGate } from '@/features/site/SiteSettingsProvider'
import { resolveThemeSurface } from '@/features/site/theme-surface'
import { avatarListKeys } from '@/lib/account-avatars'
import { ApiError } from '@/lib/api'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { homePathForRole } from '@toeic/shared'
import { Suspense, lazy, useLayoutEffect, type ComponentType } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'

function lazyNamed<T extends Record<string, ComponentType<never>>, K extends keyof T>(
  loader: () => Promise<T>,
  name: K,
) {
  return lazy(() => loader().then((m) => ({ default: m[name] as ComponentType<object> })))
}

const AssignmentsPage = lazyNamed(() => import('@/features/assignments/AssignmentsPage'), 'AssignmentsPage')
const BugReportsPage = lazyNamed(() => import('@/features/bugs/BugReportsPage'), 'BugReportsPage')
const DashboardPage = lazyNamed(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage')
const ExamPlayerPage = lazyNamed(() => import('@/features/exams/ExamPlayerPage'), 'ExamPlayerPage')
const ResultPage = lazyNamed(() => import('@/features/exams/ResultPage'), 'ResultPage')
const ReviewPage = lazyNamed(() => import('@/features/exams/ReviewPage'), 'ReviewPage')
const StaffHonorPage = lazyNamed(() => import('@/features/honor/StaffHonorPage'), 'StaffHonorPage')
const StudentHonorPage = lazyNamed(() => import('@/features/honor/StudentHonorPage'), 'StudentHonorPage')
const PetsPage = lazyNamed(() => import('@/features/pets/PetsPage'), 'PetsPage')
const ListeningDrillsPage = lazyNamed(() => import('@/features/practice/ListeningDrillsPage'), 'ListeningDrillsPage')
const PracticePage = lazyNamed(() => import('@/features/practice/PracticePage'), 'PracticePage')
const ReadingDrillsPage = lazyNamed(() => import('@/features/practice/ReadingDrillsPage'), 'ReadingDrillsPage')
const ProgressPage = lazyNamed(() => import('@/features/progress/ProgressPage'), 'ProgressPage')
const StaffProfilePage = lazyNamed(() => import('@/features/settings/AvatarSettings'), 'StaffProfilePage')
const SettingsPage = lazyNamed(() => import('@/features/settings/SettingsPage'), 'SettingsPage')
const FlashcardPage = lazyNamed(() => import('@/features/study/FlashcardPage'), 'FlashcardPage')
const GrammarLessonPage = lazyNamed(() => import('@/features/study/GrammarLessonPage'), 'GrammarLessonPage')
const NotebookPage = lazyNamed(() => import('@/features/study/NotebookPage'), 'NotebookPage')
const StudyPage = lazyNamed(() => import('@/features/study/StudyPage'), 'StudyPage')
const VocabGamesPage = lazyNamed(() => import('@/features/study/VocabGamesPage'), 'VocabGamesPage')
const AdminStudyPage = lazyNamed(() => import('@/features/teacher/admin/AdminStudyPage'), 'AdminStudyPage')
const SiteSettingsPage = lazyNamed(() => import('@/features/teacher/admin/SiteSettingsPage'), 'SiteSettingsPage')
const ViewAsPage = lazyNamed(() => import('@/features/teacher/admin/ViewAsPage'), 'ViewAsPage')
const TeacherAssignmentsPage = lazyNamed(
  () => import('@/features/teacher/assignments/TeacherAssignmentsPage'),
  'TeacherAssignmentsPage',
)
const ExamBankPage = lazyNamed(() => import('@/features/teacher/exams/ExamBankPage'), 'ExamBankPage')
const ReportsPage = lazyNamed(() => import('@/features/teacher/reports/ReportsPage'), 'ReportsPage')
const StudentDetailPage = lazyNamed(() => import('@/features/teacher/users/StudentDetailPage'), 'StudentDetailPage')
const TeacherDashboardPage = lazyNamed(
  () => import('@/features/teacher/users/TeacherDashboardPage'),
  'TeacherDashboardPage',
)

function FullPageSpinner() {
  return <LoadingScreen />
}

/** Switches surface: `splash` (loading), `login` (login gate with effects), `plain` (exam rooms, or study pages when theme backdrop is toggled off), or `shell` (backdrop in margins). */
function ThemeSurfaceSync() {
  const setSurface = useThemeGate()
  const { studyBackdrop } = useStudyBackdrop()
  const { status, user } = useAuth()
  const { pathname } = useLocation()
  const surface = resolveThemeSurface({ status, hasUser: Boolean(user), pathname, studyBackdrop })
  useLayoutEffect(() => {
    setSurface(surface)
    document.documentElement.classList.toggle('exam-plain', surface === 'plain')
  }, [surface, setSurface])
  return null
}

/**
 * Protected-route guard (AUTH-011).
 * loading → spinner · anonymous → /login · temp password → /change-password · wrong role → own home.
 */
function RequireAuth({ audience }: { audience: 'student' | 'staff' }) {
  const { status, user } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <FullPageSpinner />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />
  const isStudent = user.role === 'STUDENT'
  if ((audience === 'student') !== isStudent) return <Navigate to={homePathForRole(user.role)} replace />
  const Shell = isStudent ? StudentShell : AdminShell
  return (
    <Shell>
      <Suspense fallback={<PageLoading message="Đang tải trang…" />}>
        <Outlet />
      </Suspense>
      <ViewAsBanner />
    </Shell>
  )
}

function StaffGrant({ need }: { need: 'manage' | 'assignments' | 'progress' | 'admin' }) {
  const { user } = useAuth()
  if (!user) return null
  if (need === 'admin') return user.role === 'ADMIN' ? <Outlet /> : <Navigate to="/admin" replace />
  if (user.role === 'ADMIN') return <Outlet />
  const grants = user.permissions
  const allowed =
    need === 'manage' ? grants.manageAssignments
    : need === 'assignments' ? grants.manageAssignments || grants.viewProgress
    : grants.viewProgress
  return allowed ? <Outlet /> : <Navigate to="/admin" replace />
}

function AppRoutes() {
  const { status, user } = useAuth()
  const home = user ? (user.mustChangePassword ? '/change-password' : homePathForRole(user.role)) : '/login'

  return (
    <Routes>
      <Route path="/" element={status === 'loading' ? <FullPageSpinner /> : <Navigate to={home} replace />} />
      <Route path="/login" element={status === 'loading' ? <FullPageSpinner /> : user ? <Navigate to={home} replace /> : <LoginPage />} />
      <Route path="/change-password" element={status === 'loading' ? <FullPageSpinner /> : <ChangePasswordPage />} />
      <Route path="/404" element={<NotFoundPage />} />
      <Route path="/error" element={<SystemErrorPage />} />
      <Route element={<RequireAuth audience="student" />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/study" element={<StudyPage />} />
        <Route path="/study/notebook" element={<NotebookPage />} />
        <Route path="/study/flashcards" element={<FlashcardPage />} />
        <Route path="/study/games" element={<VocabGamesPage />} />
        <Route path="/grammar/:topicId" element={<GrammarLessonPage />} />
        <Route path="/practice" element={<PracticePage />} />
        <Route path="/practice/listening" element={<ListeningDrillsPage />} />
        <Route path="/practice/reading" element={<ReadingDrillsPage />} />
        <Route path="/assignments" element={<AssignmentsPage />} />
        <Route path="/honor" element={<StudentHonorPage />} />
        <Route path="/pets" element={<PetsPage />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/attempts/:attemptId/play" element={<ExamPlayerPage />} />
        <Route path="/attempts/:attemptId/result" element={<ResultPage />} />
        <Route path="/attempts/:attemptId/review" element={<ReviewPage />} />
      </Route>
      <Route element={<RequireAuth audience="staff" />}>
        <Route path="/admin" element={<TeacherDashboardPage />} />
        <Route path="/admin/profile" element={<StaffProfilePage />} />
        <Route path="/admin/honor" element={<StaffHonorPage />} />
        <Route element={<StaffGrant need="progress" />}>
          <Route path="/admin/students/:studentId" element={<StudentDetailPage />} />
          <Route path="/admin/students/:studentId/attempts/:attemptId" element={<ResultPage />} />
          <Route path="/admin/students/:studentId/attempts/:attemptId/review" element={<ReviewPage />} />
          <Route path="/admin/reports" element={<ReportsPage />} />
        </Route>
        <Route element={<StaffGrant need="manage" />}>
          <Route path="/admin/exams" element={<ExamBankPage />} />
        </Route>
        <Route element={<StaffGrant need="assignments" />}>
          <Route path="/admin/assignments" element={<TeacherAssignmentsPage />} />
        </Route>
        <Route element={<StaffGrant need="admin" />}>
          <Route path="/admin/view-as" element={<ViewAsPage />} />
          <Route path="/admin/pets" element={<PetsPage />} />
          <Route path="/admin/study" element={<AdminStudyPage />} />
          <Route path="/admin/bugs" element={<BugReportsPage />} />
          <Route path="/admin/settings" element={<SiteSettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={status === 'loading' ? <FullPageSpinner /> : <NotFoundPage />} />
    </Routes>
  )
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      // Auth errors are handled centrally in api() — don't hammer the API retrying them.
      retry: (count, err) => !(err instanceof ApiError && err.status < 500 && err.status !== 0) && count < 2,
    },
  },
})

for (const queryKey of avatarListKeys) {
  queryClient.setQueryDefaults(queryKey, { refetchOnWindowFocus: 'always' })
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SiteSettingsProvider>
          <BrowserRouter>
            <RouteErrorBoundary>
              <ThemeSurfaceSync />
              <Suspense fallback={<FullPageSpinner />}>
                <AppRoutes />
              </Suspense>
            </RouteErrorBoundary>
          </BrowserRouter>
        </SiteSettingsProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
