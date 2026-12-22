import { AVATAR_FRAMES, type AvatarFrameDef, type FrameCategory, type PointLedgerEntryDto, type Role } from '@toeic/shared'

export type WardrobeTab = 'frames' | 'wallet'
export type FrameFilterId = 'ALL' | 'UNLOCKED' | FrameCategory
export type LedgerFilterId = 'ALL' | 'IN' | 'OUT'
export type PetTabId = 'garden' | 'incubators' | 'quests' | 'shop'

const VALID_PET_TABS: ReadonlySet<PetTabId> = new Set(['garden', 'incubators', 'quests', 'shop'])

/** Returns frames visible to the current role (students do not see staff-only frames). */
export function getCatalogFramesForRole(role: Role | string): AvatarFrameDef[] {
  if (role === 'ADMIN' || role === 'TEACHER') return AVATAR_FRAMES
  return AVATAR_FRAMES.filter((f) => f.category !== 'STAFF')
}

/** Filters catalog frames by category or unlocked status. */
export function filterCatalogFrames(
  frames: readonly AvatarFrameDef[],
  filterId: FrameFilterId,
  unlockedIds: ReadonlySet<string>,
  isStaff: boolean,
): AvatarFrameDef[] {
  if (filterId === 'ALL') return [...frames]
  if (filterId === 'UNLOCKED') {
    return isStaff ? [...frames] : frames.filter((f) => unlockedIds.has(f.id))
  }
  return frames.filter((f) => f.category === filterId)
}

export type FrameExpiryDisplay = {
  full: string
  short: string
  expired: boolean
}

/** Formats frame expiration into full and compact labels; returns null for permanent frames. */
export function formatFrameExpiry(iso: string | null, nowMs = Date.now()): FrameExpiryDisplay | null {
  if (!iso) return null
  const ms = new Date(iso).getTime() - nowMs
  if (Number.isNaN(ms) || ms <= 0) {
    return { full: 'Đã hết hạn', short: 'Hết hạn', expired: true }
  }
  const days = Math.floor(ms / 86_400_000)
  const hours = Math.max(1, Math.floor((ms % 86_400_000) / 3_600_000))
  if (days > 0) {
    return {
      full: `Còn ${days} ngày ${hours} giờ`,
      short: `${days}N ${hours}g`,
      expired: false,
    }
  }
  return {
    full: `Còn ${hours} giờ`,
    short: `${hours}g`,
    expired: false,
  }
}

/** Computes total earned and spent points from ledger entries. */
export function summarizePointLedger(ledger: readonly PointLedgerEntryDto[]): { totalEarned: number; totalSpent: number } {
  let totalEarned = 0
  let totalSpent = 0
  for (const item of ledger) {
    if (item.delta >= 0) totalEarned += item.delta
    else totalSpent += Math.abs(item.delta)
  }
  return { totalEarned, totalSpent }
}

/** Filters point ledger entries by direction. */
export function filterPointLedger(ledger: readonly PointLedgerEntryDto[], filter: LedgerFilterId): PointLedgerEntryDto[] {
  if (filter === 'ALL') return [...ledger]
  if (filter === 'IN') return ledger.filter((item) => item.delta >= 0)
  return ledger.filter((item) => item.delta < 0)
}

/** Parses the `?tab=` query param on PetsPage safely. */
export function parsePetTab(raw: string | null): PetTabId {
  if (raw && VALID_PET_TABS.has(raw as PetTabId)) return raw as PetTabId
  return 'garden'
}
