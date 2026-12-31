import { DEFAULT_HONOR_REWARD_CONFIG, DEFAULT_PET_HONOR_REWARD_CONFIG } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import {
  MAX_HONOR_REWARD_POINTS,
  MAX_PET_REWARD_ITEM_QTY,
  clampPetItemQty,
  clampRewardPoints,
  cloneHonorConfig,
  formatPeriodPointsSummary,
  formatPetPeriodPointsSummary,
  hasNonDecreasingPointIssue,
  hasPetNonDecreasingPointIssue,
  isHonorConfigEqual,
  isHonorPeriodConfigEqual,
  isHonorScopeConfigEqual,
  isPetConfigEqual,
  isPetPeriodConfigEqual,
  isPetScopeConfigEqual,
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

  it('clamps and truncates pet reward item quantity to [0, 50]', () => {
    expect(clampPetItemQty('12')).toBe(12)
    expect(clampPetItemQty(3.9)).toBe(3)
    expect(clampPetItemQty(-4)).toBe(0)
    expect(clampPetItemQty(999)).toBe(MAX_PET_REWARD_ITEM_QTY)
    expect(clampPetItemQty('abc')).toBe(0)
    expect(clampPetItemQty(Number.NaN)).toBe(0)
  })

  it('compares pet reward period, scope, and full configs while normalizing null itemId qty', () => {
    const a = DEFAULT_PET_HONOR_REWARD_CONFIG.class.week.map((t) => ({ ...t }))
    const b = DEFAULT_PET_HONOR_REWARD_CONFIG.class.week.map((t) => ({ ...t }))
    a[2] = { ...a[2]!, itemId: null, itemQty: 5 }
    b[2] = { ...b[2]!, itemId: null, itemQty: 0 }
    expect(isPetPeriodConfigEqual(a, b)).toBe(true)

    const cloned = cloneHonorConfig(DEFAULT_HONOR_REWARD_CONFIG)
    expect(isPetConfigEqual(cloned.pet, DEFAULT_PET_HONOR_REWARD_CONFIG)).toBe(true)
    expect(isPetConfigEqual(undefined, DEFAULT_PET_HONOR_REWARD_CONFIG)).toBe(true)

    cloned.pet!.center.month[0]!.points += 50
    expect(isPetScopeConfigEqual(cloned.pet!.class, DEFAULT_PET_HONOR_REWARD_CONFIG.class)).toBe(true)
    expect(isPetScopeConfigEqual(cloned.pet!.center, DEFAULT_PET_HONOR_REWARD_CONFIG.center)).toBe(false)
    expect(isPetConfigEqual(cloned.pet, DEFAULT_PET_HONOR_REWARD_CONFIG)).toBe(false)
  })

  it('detects pet non-decreasing point issues and formats pet summary', () => {
    const base = DEFAULT_PET_HONOR_REWARD_CONFIG.center.month.map((t) => ({ ...t }))
    expect(hasPetNonDecreasingPointIssue(base)).toBe(false)

    const inverted = base.map((t) => (t.place === 3 ? { ...t, points: t.points + 10000 } : t))
    expect(hasPetNonDecreasingPointIssue(inverted)).toBe(true)

    expect(formatPetPeriodPointsSummary([
      { place: 1, points: 1000, itemId: 'egg-epic', itemQty: 1 },
      { place: 2, points: 600, itemId: 'egg-rare', itemQty: 1 },
      { place: 3, points: 300, itemId: null, itemQty: 0 },
    ])).toBe('1.000 / 600 / 300đ')
  })
})
