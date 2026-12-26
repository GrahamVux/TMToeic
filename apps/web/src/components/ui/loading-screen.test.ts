import { computeSpinDelayMs } from './LoadingScreen'
import { describe, expect, it } from 'vitest'

describe('computeSpinDelayMs', () => {
  it('returns 0 at origin and exact cycle multiples', () => {
    expect(computeSpinDelayMs(1000, 1000, 950)).toBe(0)
    expect(computeSpinDelayMs(1950, 1000, 950)).toBe(0)
    expect(computeSpinDelayMs(2900, 1000, 950)).toBe(0)
  })

  it('returns identical negative phase offsets across cycles for seamless handoff', () => {
    const first = computeSpinDelayMs(1250, 1000, 950)
    const second = computeSpinDelayMs(2200, 1000, 950)
    expect(first).toBe(-250)
    expect(second).toBe(-250)
    expect(first).toBeGreaterThan(-950)
    expect(first).toBeLessThanOrEqual(0)
  })

  it('handles negative clock skew and invalid inputs safely', () => {
    const skewed = computeSpinDelayMs(900, 1000, 950)
    expect(skewed).toBe(-850)
    expect(computeSpinDelayMs(Number.NaN, 1000, 950)).toBe(0)
    expect(computeSpinDelayMs(1000, Number.POSITIVE_INFINITY, 950)).toBe(0)
    expect(computeSpinDelayMs(1000, 500, 0)).toBe(0)
  })
})
