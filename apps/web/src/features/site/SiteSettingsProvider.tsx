import { useAuth } from '@/app/AuthContext'
import { apiAssetUrl } from '@/lib/api'
import { DEFAULT_SITE_SETTINGS, effectiveSiteForUser, findCustomThemePreset, type SiteSettingsDto } from '@toeic/shared'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { getCustomBgMeta, loadCustomBgBlob, onCustomBgChange, type CustomBgMeta } from './custom-background'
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

export type ThemePreview = Partial<Pick<SiteSettingsDto, 'theme' | 'backgroundMode' | 'themePreset'>> & {
  customBgUrl?: string | null
  customScrim?: number
  colorMode?: ColorMode
}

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
  const { user, viewing } = useAuth()
  const q = useSiteSettings()
  const rawSite = q.data ?? fallback
  const site = useMemo(
    () => effectiveSiteForUser(rawSite, user?.themePreset, user?.role === 'STUDENT'),
    [rawSite, user?.themePreset, user?.role],
  )
  const [preview, setPreview] = useState<ThemePreview | null>(null)
  const [colorMode, setColorModeState] = useState<ColorMode>(() => getStoredColorMode())
  const [studyBackdrop, setStudyBackdropState] = useState<boolean>(() => getStoredStudyBackdrop())
  const [surface, setSurface] = useState<ThemeSurface>('splash')
  const onGate = surface === 'splash' || surface === 'login'

  // Strict per-user isolation: load custom background only for the signed-in STUDENT outside View-As.
  const canUseCustomBg = user?.role === 'STUDENT' && !viewing
  const customUserId = canUseCustomBg ? user?.id : undefined
  const [customRev, setCustomRev] = useState(0)
  const [customMeta, setCustomMeta] = useState<CustomBgMeta | null>(null)
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null)

  useEffect(() => {
    setPreview(null)
  }, [user?.id, viewing])

  useEffect(() => {
    return onCustomBgChange(() => setCustomRev((r) => r + 1))
  }, [])

  useEffect(() => {
    let active = true
    let createdUrl: string | null = null
    if (!customUserId) {
      setCustomMeta(null)
      setCustomBgUrl(null)
      return () => {}
    }
    const meta = getCustomBgMeta(customUserId)
    setCustomMeta(meta)
    if (!meta?.enabled) {
      setCustomBgUrl(null)
      return () => {}
    }
    void loadCustomBgBlob(customUserId).then((blob) => {
      if (!active) return
      if (blob) {
        createdUrl = URL.createObjectURL(blob)
        setCustomBgUrl(createdUrl)
      } else {
        setCustomBgUrl(null)
      }
    })
    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [customUserId, customRev])

  const baseSite = useMemo<SiteSettingsDto>(() => {
    if (preview) {
      return {
        ...site,
        theme: preview.theme ?? site.theme,
        backgroundMode: preview.customBgUrl ? 'fixed' : (preview.backgroundMode ?? site.backgroundMode),
        themePreset: preview.themePreset ?? site.themePreset,
      }
    }
    if (customMeta?.enabled && customBgUrl) {
      return {
        ...site,
        theme: customMeta.theme,
        backgroundMode: 'fixed',
      }
    }
    return site
  }, [site, preview, customMeta, customBgUrl])

  const activeCustomPreset = useMemo(() => {
    if (baseSite.backgroundMode !== 'gradient') return null
    return findCustomThemePreset(rawSite, baseSite.themePreset)
  }, [baseSite.backgroundMode, baseSite.themePreset, rawSite])

  const activeSite = useMemo<SiteSettingsDto>(() => {
    if (!preview && !(customMeta?.enabled && customBgUrl) && activeCustomPreset) {
      return {
        ...baseSite,
        theme: activeCustomPreset.theme,
      }
    }
    return baseSite
  }, [baseSite, preview, customMeta, customBgUrl, activeCustomPreset])

  const hasPreviewBg = preview && Object.prototype.hasOwnProperty.call(preview, 'customBgUrl')
  const studentLocalBgUrl = customMeta?.enabled && customBgUrl ? customBgUrl : null
  const activeCustomBgUrl = hasPreviewBg
    ? (preview.customBgUrl ?? null)
    : (studentLocalBgUrl ?? (activeCustomPreset ? apiAssetUrl(activeCustomPreset.imageUrl) : null))
  const activeCustomScrim =
    preview?.customScrim ??
    (studentLocalBgUrl ? customMeta?.scrimOpacity : undefined) ??
    activeCustomPreset?.scrimOpacity ??
    0.72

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

  const skyLocked = activeSite.backgroundMode === 'sky' && !activeCustomBgUrl
  const effectiveMode: ColorMode = skyLocked
    ? 'light'
    : preview?.colorMode ?? (customMeta?.enabled && customBgUrl && !preview ? customMeta.preferredMode : colorMode)

  function setColorMode(mode: ColorMode) {
    setStoredColorMode(mode)
    setColorModeState(mode)
    applySiteTheme(activeSite, mode, onGate)
  }

  function toggleColorMode() {
    if (skyLocked) return
    setColorMode(colorMode === 'dark' ? 'light' : 'dark')
  }

  useEffect(() => {
    applySiteTheme(activeSite, effectiveMode, onGate)
    document.documentElement.classList.toggle(
      'shell-backdrop',
      surface === 'shell' && (activeSite.backgroundMode !== 'fixed' || Boolean(activeCustomBgUrl)),
    )
  }, [activeSite, effectiveMode, onGate, surface, activeCustomBgUrl])

  const showCustomBg = Boolean(activeCustomBgUrl) && surface !== 'plain'
  const showTheme = !showCustomBg && activeSite.backgroundMode === 'gradient' && surface !== 'plain'
  const customScrimColor =
    effectiveMode === 'dark'
      ? `rgba(9, 14, 26, ${activeCustomScrim})`
      : `rgba(248, 250, 252, ${activeCustomScrim})`

  return (
    <StudyBackdropContext.Provider value={studyBackdropValue}>
      <ThemePreviewContext.Provider value={setPreview}>
        <ThemeGateContext.Provider value={setSurface}>
          <ColorModeContext.Provider value={{ colorMode: effectiveMode, setColorMode, toggleColorMode }}>
            <RawSiteContext.Provider value={rawSite}>
              <SiteContext.Provider value={activeSite}>
                {showCustomBg ? (
                  <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
                    <img src={activeCustomBgUrl!} alt="" draggable={false} className="h-full w-full object-cover" />
                    <div className="absolute inset-0" style={{ backgroundColor: customScrimColor }} />
                  </div>
                ) : activeSite.backgroundMode === 'sky' && surface !== 'plain' ? (
                  <SkyBackdrop />
                ) : showTheme ? (
                  <ThemeBackdrop animated={surface === 'login'} />
                ) : (
                  <div aria-hidden="true" className="site-wash pointer-events-none fixed inset-0 z-0 overflow-hidden" />
                )}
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

/** Live unsaved preview updater (used by Admin SiteSettingsPage and Student SettingsPage). */
export function useThemePreview() {
  return useContext(ThemePreviewContext)
}

/** Controls surface mode: `splash`, `login`, `shell`, `plain`. */
export function useThemeGate() {
  return useContext(ThemeGateContext)
}

/** Toggle showing the illustrated/sky/custom backdrop on student study routes (`/study*`, `/grammar/*`). */
export function useStudyBackdrop() {
  return useContext(StudyBackdropContext)
}
