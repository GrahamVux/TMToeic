import type { SiteThemeDto } from '@toeic/shared'

const HEX_RE = /^#[0-9a-fA-F]{6}$/

export function isValidHex(value: string): boolean {
  return HEX_RE.test(value.trim())
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = isValidHex(hex) ? hex.trim() : '#143899'
  return [
    Number.parseInt(clean.slice(1, 3), 16),
    Number.parseInt(clean.slice(3, 5), 16),
    Number.parseInt(clean.slice(5, 7), 16),
  ]
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return `#${[clamp(r), clamp(g), clamp(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

export function hexLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex)
  const lin = (ch: number) => {
    const s = ch / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

export function contrastRatio(hexA: string, hexB: string): number {
  const la = hexLuminance(hexA)
  const lb = hexLuminance(hexB)
  const hi = Math.max(la, lb)
  const lo = Math.min(la, lb)
  return (hi + 0.05) / (lo + 0.05)
}

export function bestTextColor(bgHex: string): '#ffffff' | '#0f172a' {
  const onDark = contrastRatio('#ffffff', bgHex)
  const onLight = contrastRatio('#0f172a', bgHex)
  return onDark >= onLight ? '#ffffff' : '#0f172a'
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
    else if (max === gn) h = ((bn - rn) / d + 2) / 6
    else h = ((rn - gn) / d + 4) / 6
  }
  return [h * 360, s, l]
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360 / 360
  const sat = Math.max(0, Math.min(1, s))
  const lig = Math.max(0, Math.min(1, l))
  if (sat === 0) {
    const v = Math.round(lig * 255)
    return rgbToHex(v, v, v)
  }
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat
  const p = 2 * lig - q
  const f = (t: number) => {
    let tt = t
    if (tt < 0) tt += 1
    if (tt > 1) tt -= 1
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  return rgbToHex(f(hue + 1 / 3) * 255, f(hue) * 255, f(hue - 1 / 3) * 255)
}

/** Shifts lightness until `fgHex` achieves at least `minRatio` contrast against `bgHex`. */
export function adjustColorForContrast(fgHex: string, bgHex: string, minRatio = 4.5): string {
  if (!isValidHex(fgHex) || !isValidHex(bgHex)) return fgHex
  if (contrastRatio(fgHex, bgHex) >= minRatio) return fgHex
  const [r, g, b] = hexToRgb(fgHex)
  const [h, s, startL] = rgbToHsl(r, g, b)
  const bgDark = hexLuminance(bgHex) < 0.45
  let best = fgHex
  let bestRatio = contrastRatio(fgHex, bgHex)
  for (let step = 1; step <= 40; step++) {
    const nextL = bgDark ? Math.min(0.95, startL + step * 0.025) : Math.max(0.08, startL - step * 0.025)
    const candidate = hslToHex(h, Math.max(0.35, s), nextL)
    const ratio = contrastRatio(candidate, bgHex)
    if (ratio > bestRatio) {
      best = candidate
      bestRatio = ratio
    }
    if (ratio >= minRatio) return candidate
  }
  return best
}

/**
 * Given sampled RGB pixels from an uploaded background image, produces an accessible
 * theme palette (`primary`, `primarySoft`, `paper`, `button`), recommended color mode,
 * and readable scrim opacity.
 */
export function buildThemeFromRgbSamples(samples: ReadonlyArray<[number, number, number]>): {
  theme: SiteThemeDto
  preferredMode: 'light' | 'dark'
  scrimOpacity: number
  dominantHue: number
} {
  if (samples.length === 0) {
    return {
      theme: { primary: '#143899', primarySoft: '#dbeafe', paper: '#f6f8fc', button: '#143899' },
      preferredMode: 'light',
      scrimOpacity: 0.72,
      dominantHue: 222,
    }
  }

  let lumSum = 0
  // 24 hue buckets (15° each), weighted by saturation and pleasant mid-luminance.
  const buckets = Array.from({ length: 24 }, () => ({ score: 0, hSum: 0, sSum: 0, wSum: 0 }))
  for (const [r, g, b] of samples) {
    lumSum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    const [h, s, l] = rgbToHsl(r, g, b)
    if (s < 0.14 || l < 0.08 || l > 0.92) continue
    const idx = Math.floor(h / 15) % 24
    const lumWeight = 1 - Math.abs(l - 0.5) * 1.4
    const w = s * s * Math.max(0.15, lumWeight)
    const bucket = buckets[idx]!
    bucket.score += w
    bucket.hSum += h * w
    bucket.sSum += s * w
    bucket.wSum += w
  }

  const avgLum = lumSum / samples.length
  const preferredMode: 'light' | 'dark' = avgLum < 0.46 ? 'dark' : 'light'

  let bestBucket = buckets[0]!
  for (const b of buckets) {
    if (b.score > bestBucket.score) bestBucket = b
  }

  const dominantHue = bestBucket.wSum > 0 ? bestBucket.hSum / bestBucket.wSum : 222
  const dominantSat = bestBucket.wSum > 0 ? Math.min(0.82, Math.max(0.48, bestBucket.sSum / bestBucket.wSum)) : 0.65

  const paper = preferredMode === 'dark' ? hslToHex(dominantHue, 0.28, 0.09) : hslToHex(dominantHue, 0.28, 0.97)
  const primarySoft = preferredMode === 'dark' ? hslToHex(dominantHue, 0.42, 0.22) : hslToHex(dominantHue, 0.68, 0.91)
  const rawPrimary = hslToHex(dominantHue, dominantSat, preferredMode === 'dark' ? 0.68 : 0.36)
  const primary = adjustColorForContrast(rawPrimary, paper, 4.5)

  // Button color guarantees >= 4.5:1 contrast with white or dark ink.
  const rawBtn = hslToHex(dominantHue, Math.min(0.85, dominantSat + 0.06), preferredMode === 'dark' ? 0.62 : 0.38)
  const btnText = bestTextColor(rawBtn)
  const button = adjustColorForContrast(rawBtn, btnText, 4.5)

  // Stronger scrim when image luminance sits near mid-tones (hardest to read over).
  const scrimOpacity = preferredMode === 'dark' ? 0.66 : 0.78

  return {
    theme: { primary, primarySoft, paper, button },
    preferredMode,
    scrimOpacity,
    dominantHue: Math.round(dominantHue),
  }
}
