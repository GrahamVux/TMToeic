import { describe, expect, it } from 'vitest'
import { resolveThemeSurface } from './theme-surface'

describe('resolveThemeSurface', () => {
  it('returns splash while auth is loading and login for anonymous /login', () => {
    expect(resolveThemeSurface({ status: 'loading', hasUser: false, pathname: '/study', studyBackdrop: true })).toBe('splash')
    expect(resolveThemeSurface({ status: 'anonymous', hasUser: false, pathname: '/login', studyBackdrop: true })).toBe('login')
    expect(resolveThemeSurface({ status: 'authenticated', hasUser: true, pathname: '/login', studyBackdrop: true })).toBe('shell')
  })

  it('syncs study and grammar routes to shell by default and plain when studyBackdrop is off', () => {
    const studyPaths = ['/study', '/study/notebook', '/study/flashcards', '/study/games', '/grammar/tenses']
    for (const pathname of studyPaths) {
      expect(resolveThemeSurface({ status: 'authenticated', hasUser: true, pathname, studyBackdrop: true })).toBe('shell')
      expect(resolveThemeSurface({ status: 'authenticated', hasUser: true, pathname, studyBackdrop: false })).toBe('plain')
    }
  })

  it('keeps exam attempt routes plain regardless of studyBackdrop', () => {
    const examPaths = ['/attempts/a1/play', '/attempts/a1/result', '/attempts/a1/review', '/admin/students/s1/attempts/a1']
    for (const pathname of examPaths) {
      expect(resolveThemeSurface({ status: 'authenticated', hasUser: true, pathname, studyBackdrop: true })).toBe('plain')
      expect(resolveThemeSurface({ status: 'authenticated', hasUser: true, pathname, studyBackdrop: false })).toBe('plain')
    }
  })

  it('keeps non-study student pages on shell regardless of studyBackdrop', () => {
    const shellPaths = ['/dashboard', '/practice', '/assignments', '/settings']
    for (const pathname of shellPaths) {
      expect(resolveThemeSurface({ status: 'authenticated', hasUser: true, pathname, studyBackdrop: true })).toBe('shell')
      expect(resolveThemeSurface({ status: 'authenticated', hasUser: true, pathname, studyBackdrop: false })).toBe('shell')
    }
  })
})
