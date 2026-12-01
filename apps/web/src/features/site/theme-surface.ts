export type ThemeSurface = 'splash' | 'login' | 'shell' | 'plain'

export const EXAM_PLAIN_ROUTE = /^\/attempts\/|^\/admin\/students\/[^/]+\/attempts\//
export const STUDY_ROUTE = /^\/(study|grammar)(\/|$)/

export function resolveThemeSurface({
  status,
  hasUser,
  pathname,
  studyBackdrop,
}: {
  status: 'loading' | 'authenticated' | 'anonymous'
  hasUser: boolean
  pathname: string
  studyBackdrop: boolean
}): ThemeSurface {
  if (status === 'loading') return 'splash'
  if (pathname === '/login' && !hasUser) return 'login'
  if (EXAM_PLAIN_ROUTE.test(pathname)) return 'plain'
  if (STUDY_ROUTE.test(pathname) && !studyBackdrop) return 'plain'
  return 'shell'
}
