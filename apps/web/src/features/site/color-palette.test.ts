import { describe, expect, it } from 'vitest'
import { adjustColorForContrast, bestTextColor, buildThemeFromRgbSamples, contrastRatio, isValidHex } from './color-palette'

describe('color-palette', () => {
  it('validates 6-digit hex codes strictly', () => {
    expect(isValidHex('#143899')).toBe(true)
    expect(isValidHex('#fff')).toBe(false)
    expect(isValidHex('143899')).toBe(false)
    expect(isValidHex('#12345z')).toBe(false)
  })

  it('computes WCAG contrast ratios accurately', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0)
    expect(contrastRatio('#143899', '#ffffff')).toBeGreaterThan(4.5)
  })

  it('adjusts low-contrast foreground colors to meet WCAG AA >= 4.5:1', () => {
    const fixed = adjustColorForContrast('#cbd5e1', '#ffffff', 4.5)
    expect(contrastRatio(fixed, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })

  it('extracts accessible dark-mode palette from dark crimson sunset samples', () => {
    const samples: Array<[number, number, number]> = [
      ...Array.from({ length: 40 }, (): [number, number, number] => [180, 40, 55]),
      ...Array.from({ length: 60 }, (): [number, number, number] => [20, 15, 28]),
    ]
    const out = buildThemeFromRgbSamples(samples)
    expect(out.preferredMode).toBe('dark')
    expect(contrastRatio(out.theme.primary, out.theme.paper)).toBeGreaterThanOrEqual(4.5)
    const btn = out.theme.button ?? out.theme.primary
    expect(contrastRatio(bestTextColor(btn), btn)).toBeGreaterThanOrEqual(4.5)
  })

  it('extracts accessible light-mode palette from bright ocean sky samples', () => {
    const samples: Array<[number, number, number]> = [
      ...Array.from({ length: 40 }, (): [number, number, number] => [20, 140, 210]),
      ...Array.from({ length: 60 }, (): [number, number, number] => [225, 240, 250]),
    ]
    const out = buildThemeFromRgbSamples(samples)
    expect(out.preferredMode).toBe('light')
    expect(contrastRatio(out.theme.primary, out.theme.paper)).toBeGreaterThanOrEqual(4.5)
    const btn = out.theme.button ?? out.theme.primary
    expect(contrastRatio(bestTextColor(btn), btn)).toBeGreaterThanOrEqual(4.5)
  })
})
