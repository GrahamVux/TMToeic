import { contrast, resolveSwitchPalette } from '@/components/ui/dark-mode-switch.palette'
import {
  DEFAULT_SITE_SETTINGS,
  DEFAULT_SITE_THEME,
  THEME_PRESET_IDS,
  effectiveSiteForUser,
  resolveThemePreset,
  type CustomThemePresetDto,
  type SiteSettingsDto,
} from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import { resolveAppliedThemeColors } from './site.queries'

const customPreset: CustomThemePresetDto = {
  id: 'custom:11111111-2222-3333-4444-555555555555',
  label: 'Độ mixi',
  imageUrl: '/api/v1/site-settings/custom-presets/custom:11111111-2222-3333-4444-555555555555/image?v=1',
  theme: {
    primary: '#a16207',
    primarySoft: '#fef08a',
    paper: '#1c1917',
    button: '#b45309',
  },
  scrimOpacity: 0.72,
  preferredMode: 'dark',
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
}

function makeSite(overrides: Partial<SiteSettingsDto> = {}): SiteSettingsDto {
  return {
    ...DEFAULT_SITE_SETTINGS,
    updatedAt: '2027-01-01T00:00:00.000Z',
    customThemePresets: [customPreset],
    studentAllowedThemes: [...DEFAULT_SITE_SETTINGS.studentAllowedThemes, customPreset.id],
    ...overrides,
  }
}

describe('effectiveSiteForUser', () => {
  it('keeps Admin custom preset colors when student uses class default (null)', () => {
    const adminSite = makeSite({
      backgroundMode: 'gradient',
      themePreset: customPreset.id,
      theme: customPreset.theme,
    })
    const effective = effectiveSiteForUser(adminSite, null, true)
    expect(effective.themePreset).toBe(customPreset.id)
    expect(effective.theme).toEqual(customPreset.theme)
  })

  it('resets theme to DEFAULT_SITE_THEME when student explicitly picks classic even if Admin customized colors', () => {
    const customDefault = makeSite({
      backgroundMode: 'gradient',
      themePreset: customPreset.id,
      theme: customPreset.theme,
    })
    expect(effectiveSiteForUser(customDefault, 'classic', true)).toMatchObject({
      backgroundMode: 'gradient',
      themePreset: 'classic',
      theme: DEFAULT_SITE_THEME,
    })

    const customizedClassic = makeSite({
      backgroundMode: 'gradient',
      themePreset: 'classic',
      theme: { primary: '#991b1b', primarySoft: '#fecaca', paper: '#fef2f2', button: '#b91c1c' },
    })
    expect(effectiveSiteForUser(customizedClassic, 'classic', true)).toMatchObject({
      backgroundMode: 'gradient',
      themePreset: 'classic',
      theme: DEFAULT_SITE_THEME,
    })
  })

  it('switches student to built-in seasonal preset or allowed custom preset', () => {
    const adminSite = makeSite({
      backgroundMode: 'gradient',
      themePreset: customPreset.id,
      theme: customPreset.theme,
    })
    const spring = effectiveSiteForUser(adminSite, 'spring', true)
    expect(spring.backgroundMode).toBe('gradient')
    expect(spring.themePreset).toBe('spring')

    const pickedCustom = effectiveSiteForUser(
      makeSite({ backgroundMode: 'fixed', themePreset: 'classic' }),
      customPreset.id,
      true,
    )
    expect(pickedCustom.themePreset).toBe(customPreset.id)
    expect(pickedCustom.theme).toEqual(customPreset.theme)
  })
})

describe('resolveAppliedThemeColors', () => {
  it('applies built-in non-classic preset accent, button, paper, and gold on inner pages (gate = false)', () => {
    const springPreset = resolveThemePreset('spring')
    const staleAdminSite = makeSite({
      backgroundMode: 'gradient',
      themePreset: 'spring',
      theme: customPreset.theme,
    })

    const light = resolveAppliedThemeColors(staleAdminSite, 'light', false)
    expect(light.usePresetPalette).toBe(true)
    expect(light.primaryHex).toBe(springPreset.lightAccent)
    expect(light.buttonHex).toBe(springPreset.lightAccent)
    expect(light.paperHex).toBe(springPreset.lightPaper)
    expect(light.goldHex).not.toBe(customPreset.theme.primarySoft)

    const dark = resolveAppliedThemeColors(staleAdminSite, 'dark', false)
    expect(dark.primaryHex).toBe(springPreset.darkAccent)
    expect(dark.buttonHex).toBe(springPreset.darkAccent)
    expect(dark.paperHex).toBe(springPreset.darkPaper)
  })

  it('preserves classic dark-mode contrast accent (#60a5fa) on gate screens', () => {
    const site = makeSite({ backgroundMode: 'gradient', themePreset: 'classic' })
    const gateDark = resolveAppliedThemeColors(site, 'dark', true)
    expect(gateDark.seasonal).toBe(true)
    expect(gateDark.usePresetPalette).toBe(true)
    expect(gateDark.primaryHex).toBe('#60a5fa')
    expect(gateDark.buttonHex).toBe('#60a5fa')
  })

  it('keeps custom preset theme colors and protects light-mode paper luminance', () => {
    const site = makeSite({
      backgroundMode: 'gradient',
      themePreset: customPreset.id,
      theme: customPreset.theme,
    })

    const light = resolveAppliedThemeColors(site, 'light', false)
    expect(light.usePresetPalette).toBe(false)
    expect(light.primaryHex).toBe(customPreset.theme.primary)
    expect(light.buttonHex).toBe(customPreset.theme.button)
    expect(light.paperHex).not.toBe(customPreset.theme.paper)

    const gateDark = resolveAppliedThemeColors(site, 'dark', true)
    expect(gateDark.seasonal).toBe(false)
    expect(gateDark.primaryHex).toBe(customPreset.theme.primary)
    expect(gateDark.buttonHex).toBe(customPreset.theme.button)
  })

  it('keeps built-in concrete presets synchronized with switch palette and WCAG AA contrast', () => {
    const concreteIds = THEME_PRESET_IDS.filter((id) => id !== 'auto')
    for (const id of concreteIds) {
      const site = makeSite({
        backgroundMode: 'gradient',
        themePreset: id,
        theme: id === 'classic' ? DEFAULT_SITE_THEME : customPreset.theme,
      })
      const switchPalette = resolveSwitchPalette({ backgroundMode: 'gradient', themePreset: id }).palette

      for (const mode of ['light', 'dark'] as const) {
        for (const gate of [false, true]) {
          const applied = resolveAppliedThemeColors(site, mode, gate)
          if (id !== 'classic' || gate) {
            expect(applied.primaryHex.toLowerCase()).toBe(
              (mode === 'light' ? switchPalette.accentLight : switchPalette.accentDark).toLowerCase(),
            )
          }
          expect(contrast(applied.button.background, applied.button.ink)).toBeGreaterThanOrEqual(4.5)
          expect(contrast(applied.accentTextHex, applied.paperHex)).toBeGreaterThanOrEqual(4.5)
          expect(contrast(applied.accentTextHex, applied.isDark ? '#141b24' : '#ffffff')).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })
})
