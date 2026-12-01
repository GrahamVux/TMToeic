import { useAuth } from '@/app/AuthContext'
import { DEFAULT_SITE_SETTINGS, effectiveSiteForUser, type SiteSettingsDto } from '@toeic/shared'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { SkyBackdrop } from './SkyBackdrop'
import { ThemeBackdrop } from './ThemeBackdrop'
import {
  applySiteTheme,
  getStoredColorMode,
  getStoredStudyBackdrop,
  setStoredColorMode,
  setStoredStudyBackdrop,
  useSiteSettings,
  type ColorMode,
} from './site.queries'
import type { ThemeSurface } from './theme-surface'

export type { ThemeSurface } from './theme-surface'

const fallback: SiteSettingsDto = { ...DEFAULT_SITE_SETTINGS, updatedAt: new Date(0).toISOString() }

const SiteContext = createContext<SiteSettingsDto>(fallback)
const RawSiteContext = createContext<SiteSettingsDto>(fallback)
const ColorModeContext = createContext<{
  colorMode: ColorMode
  setColorMode: (mode: ColorMode) => void
  toggleColorMode: () => void
}>({
  colorMode: 'light',
  setColorMode: () => {},
  toggleColorMode: () => {},
})

export type ThemePreview = Pick<SiteSettingsDto, 'theme' | 'backgroundMode' | 'themePreset'>

const ThemeGateContext = createContext<Dispatch<SetStateAction<ThemeSurface>>>(() => {})
const ThemePreviewContext = createContext<(next: ThemePreview | null) => void>(() => {})
const StudyBackdropContext = createContext<{
  studyBackdrop: boolean
  setStudyBackdrop: (enabled: boolean) => void
  toggleStudyBackdrop: () => void
}>({
  studyBackdrop: true,
  setStudyBackdrop: () => {},
  toggleStudyBackdrop: () => {},
})

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const q = useSiteSettings()
  const rawSite = q.data ?? fallback
  const site = useMemo(
    () => effectiveSiteForUser(rawSite, user?.themePreset, user?.role === 'STUDENT'),
    [rawSite, user?.themePreset, user?.role],
  )
  const [preview, setPreview] = useState<ThemePreview | null>(null)
  const activeSite = useMemo(() => (preview ? { ...site, ...preview } : site), [site, preview])
  const [colorMode, setColorModeState] = useState<ColorMode>(() => getStoredColorMode())
  const [studyBackdrop, setStudyBackdropState] = useState<boolean>(() => getStoredStudyBackdrop())
  const [surface, setSurface] = useState<ThemeSurface>('splash')
  const onGate = surface === 'splash' || surface === 'login'

  const setStudyBackdrop = useCallback((enabled: boolean) => {
    setStoredStudyBackdrop(enabled)
    setStudyBackdropState(enabled)
  }, [])

  const toggleStudyBackdrop = useCallback(() => {
    setStudyBackdropState((prev) => {
      const next = !prev
      setStoredStudyBackdrop(next)
      return next
    })
  }, [])

  const studyBackdropValue = useMemo(
    () => ({ studyBackdrop, setStudyBackdrop, toggleStudyBackdrop }),
    [studyBackdrop, setStudyBackdrop, toggleStudyBackdrop],
  )

  function setColorMode(mode: ColorMode) {
    setStoredColorMode(mode)
    setColorModeState(mode)
    applySiteTheme(activeSite, mode, onGate)
  }

  const skyLocked = activeSite.backgroundMode === 'sky'
  const effectiveMode: ColorMode = skyLocked ? 'light' : colorMode

  function toggleColorMode() {
    if (skyLocked) return
    setColorMode(colorMode === 'dark' ? 'light' : 'dark')
  }

  useEffect(() => {
    applySiteTheme(activeSite, effectiveMode, onGate)
    document.documentElement.classList.toggle('shell-backdrop', surface === 'shell' && activeSite.backgroundMode !== 'fixed')
  }, [activeSite, effectiveMode, onGate, surface])

  const showTheme = activeSite.backgroundMode === 'gradient' && surface !== 'plain'

  return (
    <StudyBackdropContext.Provider value={studyBackdropValue}>
    <ThemePreviewContext.Provider value={setPreview}>
    <ThemeGateContext.Provider value={setSurface}>
    <ColorModeContext.Provider value={{ colorMode, setColorMode, toggleColorMode }}>
      <RawSiteContext.Provider value={rawSite}>
        <SiteContext.Provider value={activeSite}>
          {activeSite.backgroundMode === 'sky' && surface !== 'plain' ? <SkyBackdrop /> : null}
          {showTheme ? <ThemeBackdrop animated={surface === 'login'} /> : null}
          {activeSite.backgroundMode !== 'sky' && !showTheme ? (
            <div aria-hidden="true" className="site-wash pointer-events-none fixed inset-0 z-0 overflow-hidden" />
          ) : null}
          <div className="relative z-10">{children}</div>
        </SiteContext.Provider>
      </RawSiteContext.Provider>
    </ColorModeContext.Provider>
    </ThemeGateContext.Provider>
    </ThemePreviewContext.Provider>
    </StudyBackdropContext.Provider>
  )
}

export function useSite() {
  return useContext(SiteContext)
}

export function useRawSite() {
  return useContext(RawSiteContext)
}

export function useColorMode() {
  return useContext(ColorModeContext)
}

/** Live unsaved preview updater (used by Admin SiteSettingsPage so header & backdrops update immediately). */
export function useThemePreview() {
  return useContext(ThemePreviewContext)
}

/** Controls surface mode: `splash` (loading), `login` (login gate with effects), `shell` (logged-in margins), `plain` (exam rooms & study pages when theme backdrop is toggled off). */
export function useThemeGate() {
  return useContext(ThemeGateContext)
}

/** Toggle showing the illustrated/sky backdrop on student study routes (`/study*`, `/grammar/*`). */
export function useStudyBackdrop() {
  return useContext(StudyBackdropContext)
}
