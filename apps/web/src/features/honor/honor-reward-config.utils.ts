import {
  DEFAULT_PET_HONOR_REWARD_CONFIG,
  type HonorPeriod,
  type HonorRewardConfig,
  type HonorScope,
  type PetHonorPeriod,
  type PetHonorRewardConfig,
  type PetHonorRewardTier,
  type RewardTierConfig,
} from '@toeic/shared'

export const MAX_HONOR_REWARD_POINTS = 100_000
export const MAX_PET_REWARD_ITEM_QTY = 50

const PERIODS: readonly HonorPeriod[] = ['week', 'month', 'year']
const PET_PERIODS: readonly PetHonorPeriod[] = ['week', 'month']
const PLACES: readonly (1 | 2 | 3)[] = [1, 2, 3]

/** Clamps and truncates raw point input to the valid [0, 100_000] integer range. */
export function clampRewardPoints(raw: string | number): number {
  const num = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.min(MAX_HONOR_REWARD_POINTS, Math.trunc(num)))
}

/** Clamps and truncates raw pet item quantity to the valid [0, 50] integer range. */
export function clampPetItemQty(raw: string | number): number {
  const num = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.min(MAX_PET_REWARD_ITEM_QTY, Math.trunc(num)))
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

/** Compares two 3-tier pet period arrays by place, points, itemId, and normalized itemQty. */
export function isPetPeriodConfigEqual(
  a: readonly PetHonorRewardTier[],
  b: readonly PetHonorRewardTier[],
): boolean {
  return PLACES.every((place) => {
    const ta = a.find((t) => t.place === place) ?? a[place - 1]
    const tb = b.find((t) => t.place === place) ?? b[place - 1]
    if (!ta || !tb) return ta === tb
    const qa = ta.itemId ? (ta.itemQty ?? 0) : 0
    const qb = tb.itemId ? (tb.itemQty ?? 0) : 0
    return (
      ta.place === tb.place &&
      ta.points === tb.points &&
      (ta.itemId ?? null) === (tb.itemId ?? null) &&
      qa === qb
    )
  })
}

/** Compares both pet periods ('week' and 'month') within a single scope ('class' or 'center'). */
export function isPetScopeConfigEqual(
  a: PetHonorRewardConfig[HonorScope],
  b: PetHonorRewardConfig[HonorScope],
): boolean {
  return PET_PERIODS.every((p) => isPetPeriodConfigEqual(a[p], b[p]))
}

/** Compares two pet honor reward configurations across both scopes and periods. */
export function isPetConfigEqual(a?: PetHonorRewardConfig, b?: PetHonorRewardConfig): boolean {
  const pa = a ?? DEFAULT_PET_HONOR_REWARD_CONFIG
  const pb = b ?? DEFAULT_PET_HONOR_REWARD_CONFIG
  return (['class', 'center'] as const).every((scope) => isPetScopeConfigEqual(pa[scope], pb[scope]))
}

/** Compares two full honor reward configurations across both scopes (including pet rewards). */
export function isHonorConfigEqual(a: HonorRewardConfig, b: HonorRewardConfig): boolean {
  return isHonorScopeConfigEqual(a.class, b.class) && isHonorScopeConfigEqual(a.center, b.center) && isPetConfigEqual(a.pet, b.pet)
}

/** Deep-clones an HonorRewardConfig so draft edits never mutate defaults or cached query data. */
export function cloneHonorConfig(src: HonorRewardConfig): HonorRewardConfig {
  const pet = src.pet ?? DEFAULT_PET_HONOR_REWARD_CONFIG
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
    pet: {
      class: {
        week: pet.class.week.map((t) => ({ ...t })),
        month: pet.class.month.map((t) => ({ ...t })),
      },
      center: {
        week: pet.center.week.map((t) => ({ ...t })),
        month: pet.center.month.map((t) => ({ ...t })),
      },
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

/** Returns true when a lower rank has strictly more points than a higher rank in a pet period. */
export function hasPetNonDecreasingPointIssue(tiers: readonly PetHonorRewardTier[]): boolean {
  const p1 = tiers.find((t) => t.place === 1) ?? tiers[0]
  const p2 = tiers.find((t) => t.place === 2) ?? tiers[1]
  const p3 = tiers.find((t) => t.place === 3) ?? tiers[2]
  if (!p1 || !p2 || !p3) return false
  return p2.points > p1.points || p3.points > p2.points
}

/** Formats Top 1–3 points for compact scope tab summaries (e.g. "1.000 / 600 / 400đ"). */
export function formatPeriodPointsSummary(tiers: readonly RewardTierConfig[]): string {
  const values = PLACES.map((place) => (findTier(tiers, place)?.points ?? 0).toLocaleString('vi-VN'))
  return `${values.join(' / ')}đ`
}

/** Formats Top 1–3 pet points for compact cycle summaries (e.g. "200 / 120 / 60đ"). */
export function formatPetPeriodPointsSummary(tiers: readonly PetHonorRewardTier[]): string {
  const values = PLACES.map((place) => ((tiers.find((t) => t.place === place) ?? tiers[place - 1])?.points ?? 0).toLocaleString('vi-VN'))
  return `${values.join(' / ')}đ`
}
