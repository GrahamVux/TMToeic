import type { HonorPeriod, HonorRewardConfig, HonorScope, RewardTierConfig } from '@toeic/shared'

export const MAX_HONOR_REWARD_POINTS = 100_000

const PERIODS: readonly HonorPeriod[] = ['week', 'month', 'year']
const PLACES: readonly (1 | 2 | 3)[] = [1, 2, 3]

/** Clamps and truncates raw point input to the valid [0, 100_000] integer range. */
export function clampRewardPoints(raw: string | number): number {
  const num = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.min(MAX_HONOR_REWARD_POINTS, Math.trunc(num)))
}

function findTier(tiers: readonly RewardTierConfig[], place: 1 | 2 | 3): RewardTierConfig | undefined {
  return tiers.find((t) => t.place === place) ?? tiers[place - 1]
}

/** Compares two 3-tier period arrays by place, points, frameId, petSkinId, and petEggId. */
export function isHonorPeriodConfigEqual(
  a: readonly RewardTierConfig[],
  b: readonly RewardTierConfig[],
): boolean {
  return PLACES.every((place) => {
    const ta = findTier(a, place)
    const tb = findTier(b, place)
    if (!ta || !tb) return ta === tb
    return (
      ta.place === tb.place &&
      ta.points === tb.points &&
      ta.frameId === tb.frameId &&
      (ta.petSkinId ?? 'none') === (tb.petSkinId ?? 'none') &&
      (ta.petEggId ?? null) === (tb.petEggId ?? null)
    )
  })
}

/** Compares all 3 periods within a single honor scope ('class' or 'center'). */
export function isHonorScopeConfigEqual(
  a: HonorRewardConfig[HonorScope],
  b: HonorRewardConfig[HonorScope],
): boolean {
  return PERIODS.every((p) => isHonorPeriodConfigEqual(a[p], b[p]))
}

/** Compares two full honor reward configurations across both scopes. */
export function isHonorConfigEqual(a: HonorRewardConfig, b: HonorRewardConfig): boolean {
  return isHonorScopeConfigEqual(a.class, b.class) && isHonorScopeConfigEqual(a.center, b.center)
}

/** Deep-clones an HonorRewardConfig so draft edits never mutate defaults or cached query data. */
export function cloneHonorConfig(src: HonorRewardConfig): HonorRewardConfig {
  return {
    class: {
      week: src.class.week.map((t) => ({ ...t })),
      month: src.class.month.map((t) => ({ ...t })),
      year: src.class.year.map((t) => ({ ...t })),
    },
    center: {
      week: src.center.week.map((t) => ({ ...t })),
      month: src.center.month.map((t) => ({ ...t })),
      year: src.center.year.map((t) => ({ ...t })),
    },
  }
}

/** Returns true when a lower rank has strictly more points than a higher rank (Top 2 > Top 1 or Top 3 > Top 2). */
export function hasNonDecreasingPointIssue(tiers: readonly RewardTierConfig[]): boolean {
  const p1 = findTier(tiers, 1)
  const p2 = findTier(tiers, 2)
  const p3 = findTier(tiers, 3)
  if (!p1 || !p2 || !p3) return false
  return p2.points > p1.points || p3.points > p2.points
}

/** Formats Top 1–3 points for compact scope tab summaries (e.g. "1.000 / 600 / 400đ"). */
export function formatPeriodPointsSummary(tiers: readonly RewardTierConfig[]): string {
  const values = PLACES.map((place) => (findTier(tiers, place)?.points ?? 0).toLocaleString('vi-VN'))
  return `${values.join(' / ')}đ`
}
