import { DEFAULT_HONOR_REWARD_CONFIG } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import {
  MAX_HONOR_REWARD_POINTS,
  clampRewardPoints,
  cloneHonorConfig,
  formatPeriodPointsSummary,
  hasNonDecreasingPointIssue,
  isHonorConfigEqual,
  isHonorPeriodConfigEqual,
  isHonorScopeConfigEqual,
} from './honor-reward-config.utils'

describe('honor-reward-config.utils', () => {
  it('clamps and truncates reward points to [0, 100_000]', () => {
    expect(clampRewardPoints('250')).toBe(250)
    expect(clampRewardPoints(129.9)).toBe(129)
    expect(clampRewardPoints(-50)).toBe(0)
    expect(clampRewardPoints(999_999)).toBe(MAX_HONOR_REWARD_POINTS)
    expect(clampRewardPoints('abc')).toBe(0)
    expect(clampRewardPoints(Number.NaN)).toBe(0)
    expect(clampRewardPoints(Number.POSITIVE_INFINITY)).toBe(0)
  })

  it('deep-clones config without mutating the source', () => {
    const cloned = cloneHonorConfig(DEFAULT_HONOR_REWARD_CONFIG)
    expect(isHonorConfigEqual(cloned, DEFAULT_HONOR_REWARD_CONFIG)).toBe(true)

    cloned.class.week[0]!.points = 999
    cloned.center.year[2]!.petEggId = null

    expect(DEFAULT_HONOR_REWARD_CONFIG.class.week[0]!.points).toBe(100)
    expect(DEFAULT_HONOR_REWARD_CONFIG.center.year[2]!.petEggId).toBe('egg-epic')
    expect(isHonorScopeConfigEqual(cloned.class, DEFAULT_HONOR_REWARD_CONFIG.class)).toBe(false)
    expect(isHonorScopeConfigEqual(cloned.center, DEFAULT_HONOR_REWARD_CONFIG.center)).toBe(false)
    expect(isHonorConfigEqual(cloned, DEFAULT_HONOR_REWARD_CONFIG)).toBe(false)
  })

  it('normalizes optional petSkinId and petEggId when comparing period configs', () => {
    const a = DEFAULT_HONOR_REWARD_CONFIG.class.week.map((t) => ({ ...t }))
    const b = DEFAULT_HONOR_REWARD_CONFIG.class.week.map((t) => ({ ...t }))
    delete a[0]!.petSkinId
    b[0]!.petSkinId = 'none'
    // Different because DEFAULT has skin-class-top1 on a[0] originally; set both to none/undefined
    b[0]!.petSkinId = 'none'
    expect(isHonorPeriodConfigEqual(a, b)).toBe(true)

    delete a[1]!.petEggId
    b[1]!.petEggId = null
    expect(isHonorPeriodConfigEqual(a, b)).toBe(true)
  })

  it('detects when lower ranks have higher points than higher ranks', () => {
    expect(hasNonDecreasingPointIssue(DEFAULT_HONOR_REWARD_CONFIG.class.week)).toBe(false)

    const tied = DEFAULT_HONOR_REWARD_CONFIG.class.week.map((t) => ({ ...t, points: 100 }))
    expect(hasNonDecreasingPointIssue(tied)).toBe(false)

    const invertedTop2 = DEFAULT_HONOR_REWARD_CONFIG.class.week.map((t) =>
      t.place === 2 ? { ...t, points: 150 } : { ...t },
    )
    expect(hasNonDecreasingPointIssue(invertedTop2)).toBe(true)

    const invertedTop3 = DEFAULT_HONOR_REWARD_CONFIG.class.week.map((t) =>
      t.place === 3 ? { ...t, points: 80 } : { ...t },
    )
    expect(hasNonDecreasingPointIssue(invertedTop3)).toBe(true)
  })

  it('formats period points summary in vi-VN locale', () => {
    expect(formatPeriodPointsSummary(DEFAULT_HONOR_REWARD_CONFIG.class.week)).toBe('100 / 60 / 40đ')
    expect(formatPeriodPointsSummary(DEFAULT_HONOR_REWARD_CONFIG.class.year)).toBe('1.000 / 600 / 400đ')
    expect(formatPeriodPointsSummary(DEFAULT_HONOR_REWARD_CONFIG.center.year)).toBe('2.500 / 1.500 / 1.000đ')
  })
})
