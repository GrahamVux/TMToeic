import { z } from 'zod'

export const PET_RARITIES = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY'] as const
export type PetRarity = (typeof PET_RARITIES)[number]

export const PET_RARITY_META: Record<
  PetRarity,
  { label: string; color: string; bg: string; border: string; ink: string }
> = {
  COMMON: { label: 'Thường', color: '#475569', bg: '#f1f5f9', border: '#cbd5e1', ink: '#334155' },
  RARE: { label: 'Hiếm', color: '#0369a1', bg: '#e0f2fe', border: '#7dd3fc', ink: '#075985' },
  EPIC: { label: 'Sử thi', color: '#be123c', bg: '#ffe4e6', border: '#fda4af', ink: '#9f1239' },
  LEGENDARY: { label: 'Huyền thoại', color: '#b45309', bg: '#fef3c7', border: '#fcd34d', ink: '#92400e' },
}

export type PetStage = 1 | 2 | 3

export type PetStageDef = {
  stage: PetStage
  name: string
  title: string
}

export type PetSpeciesDef = {
  id: string
  rarity: PetRarity
  element: 'leaf' | 'earth' | 'wind' | 'moss' | 'sakura' | 'water' | 'fire' | 'jade' | 'coral' | 'glacier' | 'thunder' | 'frost' | 'crimson' | 'lunar' | 'nocturne' | 'solar' | 'phoenix' | 'aether' | 'astral' | 'volt' | 'amber' | 'nebula'
  palette: { primary: string; secondary: string; accent: string; glow: string }
  stages: readonly [PetStageDef, PetStageDef, PetStageDef]
}

/** 22 species × 3 growth stages = 66 3D forms. */
export const PET_SPECIES = [
  // COMMON (5)
  {
    id: 'sprout-slime',
    rarity: 'COMMON',
    element: 'leaf',
    palette: { primary: '#16a34a', secondary: '#86efac', accent: '#15803d', glow: 'rgba(22,163,74,0.28)' },
    stages: [
      { stage: 1, name: 'Mầm Xanh', title: 'Sơ sinh' },
      { stage: 2, name: 'Chồi Rừng', title: 'Trưởng thành' },
      { stage: 3, name: 'Cổ Thụ Tinh', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'pebble-pup',
    rarity: 'COMMON',
    element: 'earth',
    palette: { primary: '#78716c', secondary: '#d6d3d1', accent: '#b45309', glow: 'rgba(120,113,108,0.28)' },
    stages: [
      { stage: 1, name: 'Cún Đá Nhỏ', title: 'Sơ sinh' },
      { stage: 2, name: 'Cún Thạch Anh', title: 'Trưởng thành' },
      { stage: 3, name: 'Sói Nham Thạch', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'cloud-chick',
    rarity: 'COMMON',
    element: 'wind',
    palette: { primary: '#0ea5e9', secondary: '#e0f2fe', accent: '#0284c7', glow: 'rgba(14,165,233,0.28)' },
    stages: [
      { stage: 1, name: 'Gà Bông Mây', title: 'Sơ sinh' },
      { stage: 2, name: 'Chim Gió Trắng', title: 'Trưởng thành' },
      { stage: 3, name: 'Đại Bàng Bão Tố', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'moss-turtle',
    rarity: 'COMMON',
    element: 'moss',
    palette: { primary: '#65a30d', secondary: '#bef264', accent: '#3f6212', glow: 'rgba(101,163,13,0.28)' },
    stages: [
      { stage: 1, name: 'Rùa Rêu Con', title: 'Sơ sinh' },
      { stage: 2, name: 'Rùa Đảo Hoa', title: 'Trưởng thành' },
      { stage: 3, name: 'Huyền Quy Cổ Lâm', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'sakura-bunny',
    rarity: 'COMMON',
    element: 'sakura',
    palette: { primary: '#ec4899', secondary: '#fbcfe8', accent: '#be185d', glow: 'rgba(236,72,153,0.28)' },
    stages: [
      { stage: 1, name: 'Thỏ Anh Đào', title: 'Sơ sinh' },
      { stage: 2, name: 'Thỏ Hoa Xuân', title: 'Trưởng thành' },
      { stage: 3, name: 'Linh Thỏ Bách Hoa', title: 'Tiến hóa tối thượng' },
    ],
  },
  // RARE (6)
  {
    id: 'aqua-otter',
    rarity: 'RARE',
    element: 'water',
    palette: { primary: '#0284c7', secondary: '#7dd3fc', accent: '#0369a1', glow: 'rgba(2,132,199,0.32)' },
    stages: [
      { stage: 1, name: 'Rái Cá Suối', title: 'Sơ sinh' },
      { stage: 2, name: 'Rái Cá San Hô', title: 'Trưởng thành' },
      { stage: 3, name: 'Thủ Lĩnh Đại Dương', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'ember-fox',
    rarity: 'RARE',
    element: 'fire',
    palette: { primary: '#ea580c', secondary: '#fdba74', accent: '#c2410c', glow: 'rgba(234,88,12,0.32)' },
    stages: [
      { stage: 1, name: 'Cáo Tro Ấm', title: 'Sơ sinh' },
      { stage: 2, name: 'Cáo Lửa Đỏ', title: 'Trưởng thành' },
      { stage: 3, name: 'Cửu Vĩ Hỏa Hồ', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'jade-owl',
    rarity: 'RARE',
    element: 'jade',
    palette: { primary: '#0f766e', secondary: '#5eead4', accent: '#115e59', glow: 'rgba(15,118,110,0.32)' },
    stages: [
      { stage: 1, name: 'Cú Ngọc Non', title: 'Sơ sinh' },
      { stage: 2, name: 'Cú Học Giả', title: 'Trưởng thành' },
      { stage: 3, name: 'Hiền Triết Cổ Thư', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'coral-axolotl',
    rarity: 'RARE',
    element: 'coral',
    palette: { primary: '#f43f5e', secondary: '#fda4af', accent: '#be123c', glow: 'rgba(244,63,94,0.32)' },
    stages: [
      { stage: 1, name: 'Kỳ Nhông Hồng Ngọc', title: 'Sơ sinh' },
      { stage: 2, name: 'Thủy Long Ngọc Trai', title: 'Trưởng thành' },
      { stage: 3, name: 'Hải Thần San Hô', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'baby-glacier-cub',
    rarity: 'RARE',
    element: 'glacier',
    palette: { primary: '#38bdf8', secondary: '#e0f2fe', accent: '#0369a1', glow: 'rgba(56,189,248,0.32)' },
    stages: [
      { stage: 1, name: 'Gấu Băng Nhỏ', title: 'Sơ sinh' },
      { stage: 2, name: 'Gấu Tuyết Pha Lê', title: 'Trưởng thành' },
      { stage: 3, name: 'Băng Hùng Bắc Cực', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'amber-bear',
    rarity: 'RARE',
    element: 'amber',
    palette: { primary: '#d97706', secondary: '#fde68a', accent: '#92400e', glow: 'rgba(217,119,6,0.32)' },
    stages: [
      { stage: 1, name: 'Gấu Mật Con', title: 'Sơ sinh' },
      { stage: 2, name: 'Gấu Hổ Phách', title: 'Trưởng thành' },
      { stage: 3, name: 'Thần Hùng Hổ Phách', title: 'Tiến hóa tối thượng' },
    ],
  },
  // EPIC (6)
  {
    id: 'thunder-lynx',
    rarity: 'EPIC',
    element: 'thunder',
    palette: { primary: '#1d4ed8', secondary: '#facc15', accent: '#1e3a8a', glow: 'rgba(29,78,216,0.36)' },
    stages: [
      { stage: 1, name: 'Linh Miêu Tia', title: 'Sơ sinh' },
      { stage: 2, name: 'Báo Sấm Sét', title: 'Trưởng thành' },
      { stage: 3, name: 'Lôi Thần Chiến Báo', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'frost-stag',
    rarity: 'EPIC',
    element: 'frost',
    palette: { primary: '#0891b2', secondary: '#cffafe', accent: '#155e75', glow: 'rgba(8,145,178,0.36)' },
    stages: [
      { stage: 1, name: 'Nai Tuyết Trắng', title: 'Sơ sinh' },
      { stage: 2, name: 'Hươu Băng Giá', title: 'Trưởng thành' },
      { stage: 3, name: 'Thần Lộc Cực Quang', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'crimson-griffin',
    rarity: 'EPIC',
    element: 'crimson',
    palette: { primary: '#be123c', secondary: '#fda4af', accent: '#881337', glow: 'rgba(190,18,60,0.36)' },
    stages: [
      { stage: 1, name: 'Điểu Sư Con', title: 'Sơ sinh' },
      { stage: 2, name: 'Sư Ưng Đỏ', title: 'Trưởng thành' },
      { stage: 3, name: 'Hoàng Kim Điểu Sư', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'lunar-wolf',
    rarity: 'EPIC',
    element: 'lunar',
    palette: { primary: '#6d28d9', secondary: '#ddd6fe', accent: '#4c1d95', glow: 'rgba(109,40,217,0.36)' },
    stages: [
      { stage: 1, name: 'Sói Trăng Con', title: 'Sơ sinh' },
      { stage: 2, name: 'Lang Nguyệt Bạc', title: 'Trưởng thành' },
      { stage: 3, name: 'Nguyệt Thần Thương Lang', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'nocturne-owl',
    rarity: 'EPIC',
    element: 'nocturne',
    palette: { primary: '#7c3aed', secondary: '#c4b5fd', accent: '#4c1d95', glow: 'rgba(124,58,237,0.36)' },
    stages: [
      { stage: 1, name: 'Cú Đêm Non', title: 'Sơ sinh' },
      { stage: 2, name: 'Cú Tinh Tú', title: 'Trưởng thành' },
      { stage: 3, name: 'Dạ Thần Ảo Ảnh', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'nebula-cat',
    rarity: 'EPIC',
    element: 'nebula',
    palette: { primary: '#4f46e5', secondary: '#a5f3fc', accent: '#312e81', glow: 'rgba(79,70,229,0.36)' },
    stages: [
      { stage: 1, name: 'Mèo Tinh Vân', title: 'Sơ sinh' },
      { stage: 2, name: 'Linh Miêu Ngân Hà', title: 'Trưởng thành' },
      { stage: 3, name: 'Tinh Thần Miêu Vương', title: 'Tiến hóa tối thượng' },
    ],
  },
  // LEGENDARY (5)
  {
    id: 'solar-dragon',
    rarity: 'LEGENDARY',
    element: 'solar',
    palette: { primary: '#d97706', secondary: '#fde68a', accent: '#b45309', glow: 'rgba(217,119,6,0.42)' },
    stages: [
      { stage: 1, name: 'Ấu Long Nắng', title: 'Sơ sinh' },
      { stage: 2, name: 'Hỏa Long Trẻ', title: 'Trưởng thành' },
      { stage: 3, name: 'Thái Dương Thần Long', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'celestial-phoenix',
    rarity: 'LEGENDARY',
    element: 'phoenix',
    palette: { primary: '#dc2626', secondary: '#fcd34d', accent: '#991b1b', glow: 'rgba(220,38,38,0.42)' },
    stages: [
      { stage: 1, name: 'Phượng Non', title: 'Sơ sinh' },
      { stage: 2, name: 'Hỏa Phượng Hoàng', title: 'Trưởng thành' },
      { stage: 3, name: 'Bất Tử Thiên Phượng', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'aether-qilin',
    rarity: 'LEGENDARY',
    element: 'aether',
    palette: { primary: '#143899', secondary: '#f59e0b', accent: '#0f2b78', glow: 'rgba(20,56,153,0.42)' },
    stages: [
      { stage: 1, name: 'Kỳ Lân Sơ Sinh', title: 'Sơ sinh' },
      { stage: 2, name: 'Bạch Kỳ Lân', title: 'Trưởng thành' },
      { stage: 3, name: 'Thánh Thú Kỳ Lân', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'astral-pegasus',
    rarity: 'LEGENDARY',
    element: 'astral',
    palette: { primary: '#4f46e5', secondary: '#e0e7ff', accent: '#312e81', glow: 'rgba(79,70,229,0.42)' },
    stages: [
      { stage: 1, name: 'Thiên Mã Non', title: 'Sơ sinh' },
      { stage: 2, name: 'Tinh Vân Thiên Mã', title: 'Trưởng thành' },
      { stage: 3, name: 'Thái Cổ Tinh Mã', title: 'Tiến hóa tối thượng' },
    ],
  },
  {
    id: 'volt-drake',
    rarity: 'LEGENDARY',
    element: 'volt',
    palette: { primary: '#2563eb', secondary: '#fde047', accent: '#1e3a8a', glow: 'rgba(37,99,235,0.42)' },
    stages: [
      { stage: 1, name: 'Ấu Long Sấm Sét', title: 'Sơ sinh' },
      { stage: 2, name: 'Lôi Long Giáp Vàng', title: 'Trưởng thành' },
      { stage: 3, name: 'Lôi Đế Thần Long', title: 'Tiến hóa tối thượng' },
    ],
  },
] as const satisfies readonly PetSpeciesDef[]

export type PetSpeciesId = (typeof PET_SPECIES)[number]['id']
export const PET_SPECIES_IDS = PET_SPECIES.map((s) => s.id) as [PetSpeciesId, ...PetSpeciesId[]]

export function getPetSpeciesDef(speciesId: string): PetSpeciesDef {
  return PET_SPECIES.find((s) => s.id === speciesId) ?? PET_SPECIES[0]
}

export function normalizePetAssetBase(baseUrl?: string): string {
  const trimmed = (baseUrl ?? '').trim().replace(/\/+$/, '')
  return trimmed || '/pets'
}

export function petModelFilename(speciesId: string, stage: PetStage): string {
  return `${speciesId}-stage-${stage}.glb`
}

export function petModelUrl(speciesId: string, stage: PetStage, baseUrl?: string): string {
  return `${normalizePetAssetBase(baseUrl)}/models/${petModelFilename(speciesId, stage)}`
}

export function petThumbFilename(speciesId: string, stage: PetStage): string {
  return `${speciesId}-stage-${stage}.webp`
}

export function petThumbUrl(speciesId: string, stage: PetStage, baseUrl?: string): string {
  return `${normalizePetAssetBase(baseUrl)}/thumbs/${petThumbFilename(speciesId, stage)}`
}

export function petManifestUrl(baseUrl?: string): string {
  return `${normalizePetAssetBase(baseUrl)}/models/manifest.json`
}

export function petItemIconUrl(itemId: PetInventoryItemId, baseUrl?: string): string {
  return `${normalizePetAssetBase(baseUrl)}/items/${itemId}.webp`
}

export const PET_EGG_IDS = ['egg-common', 'egg-rare', 'egg-epic', 'egg-legendary'] as const
export type PetEggId = (typeof PET_EGG_IDS)[number]

export type PetEggDef = {
  id: PetEggId
  name: string
  rarity: PetRarity
  hatchRequiredPoints: number
  description: string
  dropWeights: Record<PetRarity, number>
}

export const PET_EGGS: readonly PetEggDef[] = [
  {
    id: 'egg-common',
    name: 'Trứng Thường',
    rarity: 'COMMON',
    hatchRequiredPoints: 30,
    description: 'Ấp nhanh bằng tiến độ học. Tỉ lệ: 80% Thường · 18% Hiếm · 2% Sử thi.',
    dropWeights: { COMMON: 80, RARE: 18, EPIC: 2, LEGENDARY: 0 },
  },
  {
    id: 'egg-rare',
    name: 'Trứng Hiếm',
    rarity: 'RARE',
    hatchRequiredPoints: 60,
    description: 'Ấp từ bài tập & luyện đề. Tỉ lệ: 15% Thường · 65% Hiếm · 18% Sử thi · 2% Huyền thoại.',
    dropWeights: { COMMON: 15, RARE: 65, EPIC: 18, LEGENDARY: 2 },
  },
  {
    id: 'egg-epic',
    name: 'Trứng Sử Thi',
    rarity: 'EPIC',
    hatchRequiredPoints: 100,
    description: 'Phần thưởng chuỗi học & BXH. Tỉ lệ: 25% Hiếm · 60% Sử thi · 15% Huyền thoại.',
    dropWeights: { COMMON: 0, RARE: 25, EPIC: 60, LEGENDARY: 15 },
  },
  {
    id: 'egg-legendary',
    name: 'Trứng Huyền Thoại',
    rarity: 'LEGENDARY',
    hatchRequiredPoints: 150,
    description: 'Trứng cực phẩm Top Tháng/Năm & Shop. Tỉ lệ: 20% Sử thi · 80% Huyền thoại.',
    dropWeights: { COMMON: 0, RARE: 0, EPIC: 20, LEGENDARY: 80 },
  },
] as const

export function getPetEggDef(eggId: string): PetEggDef | undefined {
  return PET_EGGS.find((e) => e.id === eggId)
}

export const PET_FOOD_IDS = ['food-common', 'food-rare', 'food-epic', 'food-legendary'] as const
export type PetFoodId = (typeof PET_FOOD_IDS)[number]

export type PetFoodDef = {
  id: PetFoodId
  name: string
  rarity: PetRarity
  xp: number
  description: string
}

export const PET_FOODS: readonly PetFoodDef[] = [
  { id: 'food-common', name: 'Hạt Dinh Dưỡng', rarity: 'COMMON', xp: 25, description: '+25 EXP cho Pet.' },
  { id: 'food-rare', name: 'Bánh Cá Hồi', rarity: 'RARE', xp: 65, description: '+65 EXP cho Pet.' },
  { id: 'food-epic', name: 'Quả Tinh Hoa', rarity: 'EPIC', xp: 160, description: '+160 EXP cho Pet.' },
  { id: 'food-legendary', name: 'Mật Hoa Thần', rarity: 'LEGENDARY', xp: 400, description: '+400 EXP cho Pet.' },
] as const

export function getPetFoodDef(foodId: string): PetFoodDef | undefined {
  return PET_FOODS.find((f) => f.id === foodId)
}

export const PET_EVO_STONE_ID = 'evo-stone' as const
export const PET_INVENTORY_ITEM_IDS = [...PET_EGG_IDS, ...PET_FOOD_IDS, PET_EVO_STONE_ID] as const
export type PetInventoryItemId = (typeof PET_INVENTORY_ITEM_IDS)[number]

export function getPetItemLabel(itemId: string): string {
  if (itemId === PET_EVO_STONE_ID) return 'Đá Tiến Hóa'
  const egg = getPetEggDef(itemId)
  if (egg) return egg.name
  const food = getPetFoodDef(itemId)
  if (food) return food.name
  return itemId
}

export const PET_MAX_LEVEL = 50

export const PET_RARITY_POWER: Record<PetRarity, number> = {
  COMMON: 50,
  RARE: 120,
  EPIC: 250,
  LEGENDARY: 450,
}

export const PET_SKIN_POWER_BONUS = 50

export function computePetPower(input: {
  level: number
  stage: PetStage | number
  rarity: PetRarity
  equippedSkinId?: PetSkinId | string | null
}): number {
  const lvl = Math.max(1, Math.min(PET_MAX_LEVEL, Math.floor(input.level)))
  const st = Math.max(1, Math.min(3, Math.floor(input.stage)))
  const hasSkin = Boolean(input.equippedSkinId && input.equippedSkinId !== 'none')
  return lvl * 10 + st * 80 + PET_RARITY_POWER[input.rarity] + (hasSkin ? PET_SKIN_POWER_BONUS : 0)
}

export function computeCollectionScore(
  pets: ReadonlyArray<{
    level: number
    stage: PetStage | number
    rarity: PetRarity
    equippedSkinId?: PetSkinId | string | null
  }>,
): number {
  return pets.reduce((sum, p) => sum + computePetPower(p), 0)
}

export function xpForNextLevel(level: number): number {
  const safe = Math.max(1, Math.floor(level))
  return 40 + (safe - 1) * 20
}

export function applyPetXp(level: number, xp: number, gain: number): { level: number; xp: number; leveledUp: boolean } {
  let curLevel = Math.max(1, Math.min(PET_MAX_LEVEL, Math.floor(level)))
  let curXp = Math.max(0, Math.floor(xp)) + Math.max(0, Math.floor(gain))
  const startLevel = curLevel
  while (curLevel < PET_MAX_LEVEL) {
    const need = xpForNextLevel(curLevel)
    if (curXp < need) break
    curXp -= need
    curLevel += 1
  }
  if (curLevel >= PET_MAX_LEVEL) {
    curXp = 0
  }
  return { level: curLevel, xp: curXp, leveledUp: curLevel > startLevel }
}

export function effectivePetDisplayStage(stage: number, displayStage: number | null | undefined): PetStage {
  const safeStage = Number.isFinite(stage) ? Math.min(3, Math.max(1, Math.trunc(stage))) : 1
  if (displayStage === null || displayStage === undefined || !Number.isFinite(displayStage)) {
    return safeStage as PetStage
  }
  return Math.min(safeStage, Math.max(1, Math.trunc(displayStage))) as PetStage
}

export const PET_EVOLUTION_REQUIREMENTS: Record<2 | 3, { minLevel: number; stones: number }> = {
  2: { minLevel: 10, stones: 1 },
  3: { minLevel: 25, stones: 2 },
}

export const DUPLICATE_HATCH_REWARDS: Record<PetRarity, { xp: number; foodId: PetFoodId; foodQty: number }> = {
  COMMON: { xp: 80, foodId: 'food-rare', foodQty: 1 },
  RARE: { xp: 150, foodId: 'food-rare', foodQty: 1 },
  EPIC: { xp: 280, foodId: 'food-epic', foodQty: 1 },
  LEGENDARY: { xp: 500, foodId: 'food-legendary', foodQty: 1 },
}

export const PET_SKIN_IDS = [
  'none',
  'skin-class-top1',
  'skin-class-top2',
  'skin-class-top3',
  'skin-center-top1',
  'skin-center-top2',
  'skin-center-top3',
  'skin-seasonal-champion',
] as const
export type PetSkinId = (typeof PET_SKIN_IDS)[number]

export type PetSkinDef = {
  id: PetSkinId
  name: string
  category: 'FREE' | 'CLASS_TOP' | 'CENTER_TOP' | 'EVENT'
  description: string
  accent: string
  ring: string
  badge: string | null
}

export const PET_SKINS: readonly PetSkinDef[] = [
  { id: 'none', name: 'Mặc định', category: 'FREE', description: 'Tạo hình nguyên bản của Pet.', accent: '#64748b', ring: 'transparent', badge: null },
  { id: 'skin-class-top1', name: 'Vương Miện Thủ Khoa Lớp', category: 'CLASS_TOP', description: 'Độc quyền Top 1 BXH Lớp.', accent: '#d97706', ring: '#f59e0b', badge: '👑' },
  { id: 'skin-class-top2', name: 'Hào Quang Á Khoa Lớp', category: 'CLASS_TOP', description: 'Độc quyền Top 2 BXH Lớp.', accent: '#e11d48', ring: '#fb7185', badge: '✦' },
  { id: 'skin-class-top3', name: 'Vòng Nguyệt Quế Lớp', category: 'CLASS_TOP', description: 'Độc quyền Top 3 BXH Lớp.', accent: '#0f766e', ring: '#2dd4bf', badge: '🌿' },
  { id: 'skin-center-top1', name: 'Thánh Quang Thách Đấu', category: 'CENTER_TOP', description: 'Độc quyền Top 1 Toàn Trung Tâm.', accent: '#f59e0b', ring: '#fde047', badge: '👑' },
  { id: 'skin-center-top2', name: 'Huyết Long Cao Thủ', category: 'CENTER_TOP', description: 'Độc quyền Top 2 Toàn Trung Tâm.', accent: '#dc2626', ring: '#f87171', badge: '🔥' },
  { id: 'skin-center-top3', name: 'Tinh Tú Tinh Anh', category: 'CENTER_TOP', description: 'Độc quyền Top 3 Toàn Trung Tâm.', accent: '#143899', ring: '#60a5fa', badge: '⭐' },
  { id: 'skin-seasonal-champion', name: 'Hào Quang Quán Quân', category: 'EVENT', description: 'Skin sự kiện đặc biệt do Quản trị viên trao tặng.', accent: '#b45309', ring: '#fbbf24', badge: '🏆' },
] as const

export function getPetSkinDef(skinId: string): PetSkinDef {
  return PET_SKINS.find((s) => s.id === skinId) ?? PET_SKINS[0]
}

export function effectivePetSkin(skinId: string | null | undefined, expiresAt: Date | string | null | undefined, now = new Date()): PetSkinId {
  if (!skinId || skinId === 'none') return 'none'
  if (!(PET_SKIN_IDS as readonly string[]).includes(skinId)) return 'none'
  if (expiresAt) {
    const exp = typeof expiresAt === 'string' ? new Date(expiresAt) : expiresAt
    if (Number.isNaN(exp.getTime()) || exp.getTime() <= now.getTime()) return 'none'
  }
  return skinId as PetSkinId
}

export const PET_INCUBATOR_SLOTS = 2

export const INCUBATOR_PROGRESS_WEIGHTS = {
  flashcard: 1,
  vocabGame: 15,
  examSubmit: 20,
  assignmentSubmit: 30,
} as const

export const PET_QUEST_CYCLES = ['DAILY', 'WEEKLY', 'EVENT'] as const
export type PetQuestCycle = (typeof PET_QUEST_CYCLES)[number]

export const PET_QUEST_METRICS = [
  'FLASHCARDS',
  'VOCAB_GAMES',
  'STUDY_SESSIONS',
  'ASSIGNMENTS',
  'CORRECT_ANSWERS',
  'STUDY_DAYS',
  'CHECK_IN',
] as const
export type PetQuestMetric = (typeof PET_QUEST_METRICS)[number]

export const PET_QUEST_METRIC_LABELS: Record<PetQuestMetric, string> = {
  FLASHCARDS: 'Ôn thẻ Flashcard',
  VOCAB_GAMES: 'Hoàn thành ván game từ vựng',
  STUDY_SESSIONS: 'Bài luyện đề hoặc game từ vựng',
  ASSIGNMENTS: 'Hoàn thành bài tập được giao',
  CORRECT_ANSWERS: 'Trả lời đúng câu hỏi',
  STUDY_DAYS: 'Số ngày học trong kỳ',
  CHECK_IN: 'Điểm danh nhận quà sự kiện',
}

export type PetQuestReward = {
  itemId: PetInventoryItemId
  quantity: number
}

export type PetQuestDef = {
  id: 'daily-cards' | 'daily-study' | 'weekly-assignment' | 'weekly-practice' | 'weekly-streak'
  cycle: 'DAILY' | 'WEEKLY'
  metric: PetQuestMetric
  title: string
  description: string
  target: number
  unitLabel: string
  rewards: readonly PetQuestReward[]
  rewardPetXp: number
  rewardPoints: number
  sortOrder: number
}

export const PET_QUESTS: readonly PetQuestDef[] = [
  {
    id: 'daily-cards',
    cycle: 'DAILY',
    metric: 'FLASHCARDS',
    title: 'Ôn 10 thẻ Flashcard hôm nay',
    description: 'Ôn từ vựng qua Flashcard để nhận thức ăn cho Pet.',
    target: 10,
    unitLabel: 'thẻ',
    rewards: [{ itemId: 'food-common', quantity: 2 }],
    rewardPetXp: 0,
    rewardPoints: 0,
    sortOrder: 10,
  },
  {
    id: 'daily-study',
    cycle: 'DAILY',
    metric: 'STUDY_SESSIONS',
    title: 'Hoàn thành 1 bài luyện hoặc game từ vựng',
    description: 'Nộp 1 bài luyện đề (có làm bài) hoặc hoàn thành 1 ván game từ vựng hôm nay.',
    target: 1,
    unitLabel: 'lượt',
    rewards: [
      { itemId: 'food-rare', quantity: 1 },
      { itemId: 'egg-common', quantity: 1 },
    ],
    rewardPetXp: 0,
    rewardPoints: 0,
    sortOrder: 20,
  },
  {
    id: 'weekly-assignment',
    cycle: 'WEEKLY',
    metric: 'ASSIGNMENTS',
    title: 'Hoàn thành 1 Bài tập Thầy giao trong tuần',
    description: 'Nộp ít nhất 1 bài tập giáo viên giao trong tuần này.',
    target: 1,
    unitLabel: 'bài',
    rewards: [
      { itemId: 'egg-rare', quantity: 1 },
      { itemId: 'food-rare', quantity: 2 },
    ],
    rewardPetXp: 0,
    rewardPoints: 0,
    sortOrder: 30,
  },
  {
    id: 'weekly-practice',
    cycle: 'WEEKLY',
    metric: 'CORRECT_ANSWERS',
    title: 'Trả lời đúng 30 câu hỏi trong tuần',
    description: 'Tích lũy 30 câu đúng qua các bài luyện đề & bài tập tuần này.',
    target: 30,
    unitLabel: 'câu đúng',
    rewards: [
      { itemId: 'evo-stone', quantity: 1 },
      { itemId: 'food-epic', quantity: 1 },
    ],
    rewardPetXp: 0,
    rewardPoints: 0,
    sortOrder: 40,
  },
  {
    id: 'weekly-streak',
    cycle: 'WEEKLY',
    metric: 'STUDY_DAYS',
    title: 'Học đều đặn 5 ngày trong tuần',
    description: 'Có hoạt động học tập ít nhất 5 ngày khác nhau trong tuần này.',
    target: 5,
    unitLabel: 'ngày',
    rewards: [
      { itemId: 'egg-epic', quantity: 1 },
      { itemId: 'evo-stone', quantity: 1 },
    ],
    rewardPetXp: 0,
    rewardPoints: 0,
    sortOrder: 50,
  },
] as const

export type PetQuestId = string

export type PetShopCatalogItem = {
  itemId: PetInventoryItemId
  category: 'EGG' | 'FOOD' | 'EVO'
  rarity: PetRarity
  pricePoints: number
  weeklyLimit: number | null
}

export const PET_SHOP_ITEMS: readonly PetShopCatalogItem[] = [
  { itemId: 'food-common', category: 'FOOD', rarity: 'COMMON', pricePoints: 20, weeklyLimit: null },
  { itemId: 'food-rare', category: 'FOOD', rarity: 'RARE', pricePoints: 50, weeklyLimit: null },
  { itemId: 'food-epic', category: 'FOOD', rarity: 'EPIC', pricePoints: 120, weeklyLimit: 5 },
  { itemId: 'food-legendary', category: 'FOOD', rarity: 'LEGENDARY', pricePoints: 280, weeklyLimit: 3 },
  { itemId: 'egg-common', category: 'EGG', rarity: 'COMMON', pricePoints: 80, weeklyLimit: null },
  { itemId: 'egg-rare', category: 'EGG', rarity: 'RARE', pricePoints: 200, weeklyLimit: 5 },
  { itemId: 'egg-epic', category: 'EGG', rarity: 'EPIC', pricePoints: 450, weeklyLimit: 2 },
  { itemId: 'egg-legendary', category: 'EGG', rarity: 'LEGENDARY', pricePoints: 900, weeklyLimit: 1 },
  { itemId: 'evo-stone', category: 'EVO', rarity: 'EPIC', pricePoints: 250, weeklyLimit: 3 },
] as const

// ====================================================================== DTOs
export type PetCompanionSummaryDto = {
  speciesId: PetSpeciesId
  nickname: string | null
  level: number
  stage: PetStage
  displayStage?: PetStage
  rarity: PetRarity
  equippedSkinId: PetSkinId
}

export type UserPetDto = {
  id: string
  speciesId: PetSpeciesId
  nickname: string | null
  level: number
  xp: number
  xpToNext: number | null
  stage: PetStage
  displayStage: PetStage
  isActive: boolean
  equippedSkinId: PetSkinId
  hatchedAt: string
}

export type IncubatorSlotDto = {
  id: string
  slotIndex: number
  eggId: PetEggId
  requiredPoints: number
  progressPoints: number
  readyToHatch: boolean
  startedAt: string
}

export type PetQuestDto = {
  id: string
  cycle: PetQuestCycle
  metric: PetQuestMetric
  isBuiltin: boolean
  enabled: boolean
  title: string
  description: string
  progress: number
  target: number
  unitLabel: string
  claimed: boolean
  claimable: boolean
  rewards: readonly PetQuestReward[]
  rewardPetXp: number
  rewardPoints: number
  startsAt: string | null
  endsAt: string | null
}

export type AdminPetQuestDto = {
  id: string
  isBuiltin: boolean
  enabled: boolean
  cycle: PetQuestCycle
  metric: PetQuestMetric
  title: string
  description: string
  target: number
  unitLabel: string
  rewards: PetQuestReward[]
  rewardPetXp: number
  rewardPoints: number
  startsAt: string | null
  endsAt: string | null
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export type PetShopItemDto = PetShopCatalogItem & {
  boughtThisWeek: number
  remainingThisWeek: number | null
}

export type UnlockedPetSkinDto = {
  skinId: PetSkinId
  unlockedAt: string
  expiresAt: string | null
}

export type PetStateDto = {
  rewardPoints: number
  inventory: Record<PetInventoryItemId, number>
  pets: UserPetDto[]
  activePet: UserPetDto | null
  incubators: IncubatorSlotDto[]
  unlockedSkins: UnlockedPetSkinDto[]
  quests: PetQuestDto[]
  shop: PetShopItemDto[]
}

export type HatchResultDto = {
  outcome: 'NEW' | 'DUPLICATE'
  eggId: PetEggId
  speciesId: PetSpeciesId
  pet: UserPetDto
  bonusXp: number
  bonusFoodId: PetFoodId | null
  bonusFoodQty: number
}

// ====================================================================== Zod Schemas
export const startIncubateSchema = z.object({
  eggId: z.enum(PET_EGG_IDS),
  slotIndex: z.number().int().min(0).max(PET_INCUBATOR_SLOTS - 1),
})
export type StartIncubateInput = z.infer<typeof startIncubateSchema>

export const hatchIncubatorSchema = z.object({
  incubatorId: z.string().uuid(),
})
export type HatchIncubatorInput = z.infer<typeof hatchIncubatorSchema>

export const feedPetSchema = z.object({
  petId: z.string().uuid(),
  foodId: z.enum(PET_FOOD_IDS),
  quantity: z.number().int().min(1).max(50).default(1),
})
export type FeedPetInput = z.infer<typeof feedPetSchema>

export const evolvePetSchema = z.object({
  petId: z.string().uuid(),
})
export type EvolvePetInput = z.infer<typeof evolvePetSchema>

export const equipPetSchema = z.object({
  petId: z.string().uuid(),
  nickname: z.string().trim().max(32).nullable().optional(),
})
export type EquipPetInput = z.infer<typeof equipPetSchema>

export const equipPetSkinSchema = z.object({
  petId: z.string().uuid(),
  skinId: z.enum(PET_SKIN_IDS),
})
export type EquipPetSkinInput = z.infer<typeof equipPetSkinSchema>

export const equipPetStageSchema = z.object({
  petId: z.string().uuid(),
  displayStage: z.union([z.literal(1), z.literal(2), z.literal(3)]),
})
export type EquipPetStageInput = z.infer<typeof equipPetStageSchema>

export const claimPetQuestSchema = z.object({
  questId: z.string().trim().min(1).max(80),
})
export type ClaimPetQuestInput = z.infer<typeof claimPetQuestSchema>

export const adminUpsertPetQuestSchema = z
  .object({
    title: z.string().trim().min(3, 'Tiêu đề tối thiểu 3 ký tự').max(140),
    description: z.string().trim().max(400).default(''),
    cycle: z.enum(PET_QUEST_CYCLES),
    metric: z.enum(PET_QUEST_METRICS),
    target: z.number().int().min(1).max(1000),
    unitLabel: z.string().trim().min(1).max(24),
    enabled: z.boolean().default(true),
    rewards: z
      .array(
        z.object({
          itemId: z.enum(PET_INVENTORY_ITEM_IDS),
          quantity: z.number().int().min(1).max(50),
        }),
      )
      .max(5)
      .default([]),
    rewardPetXp: z.number().int().min(0).max(2000).default(0),
    rewardPoints: z.number().int().min(0).max(1000).default(0),
    startsAt: z
      .string()
      .trim()
      .refine((s) => !Number.isNaN(Date.parse(s)), 'Ngày bắt đầu không hợp lệ')
      .nullable()
      .optional(),
    endsAt: z
      .string()
      .trim()
      .refine((s) => !Number.isNaN(Date.parse(s)), 'Ngày kết thúc không hợp lệ')
      .nullable()
      .optional(),
    sortOrder: z.number().int().min(0).max(9999).default(100),
  })
  .superRefine((v, ctx) => {
    if (v.rewards.length === 0 && v.rewardPetXp <= 0 && v.rewardPoints <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['rewards'],
        message: 'Chọn ít nhất 1 phần thưởng (vật phẩm, EXP Pet hoặc Điểm thưởng).',
      })
    }
    if (v.metric === 'CHECK_IN' && v.target !== 1) {
      ctx.addIssue({ code: 'custom', path: ['target'], message: 'Nhiệm vụ điểm danh phải có mục tiêu là 1.' })
    }
    if (v.startsAt && v.endsAt && Date.parse(v.endsAt) <= Date.parse(v.startsAt)) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Ngày kết thúc phải sau ngày bắt đầu.' })
    }
  })
export type AdminUpsertPetQuestInput = z.infer<typeof adminUpsertPetQuestSchema>

export const buyPetShopSchema = z.object({
  itemId: z.enum(PET_INVENTORY_ITEM_IDS),
  quantity: z.number().int().min(1).max(20).default(1),
})
export type BuyPetShopInput = z.infer<typeof buyPetShopSchema>

export const adminGrantPetItemSchema = z
  .object({
    userId: z.string().uuid(),
    kind: z.enum(['ITEM', 'SKIN', 'STUDY_POINTS']),
    itemId: z.enum(PET_INVENTORY_ITEM_IDS).optional(),
    quantity: z.number().int().min(1).max(100).default(1),
    skinId: z.enum(PET_SKIN_IDS).optional(),
    expiresDays: z.number().int().min(1).max(365).nullable().optional(),
    studyPoints: z.number().int().min(1).max(500).optional(),
    reason: z.string().trim().min(2, 'Nhập lý do tối thiểu 2 ký tự').max(200),
  })
  .refine(
    (d) =>
      d.kind === 'ITEM'
        ? Boolean(d.itemId)
        : d.kind === 'SKIN'
          ? Boolean(d.skinId && d.skinId !== 'none')
          : typeof d.studyPoints === 'number' && d.studyPoints >= 1,
    'Chọn vật phẩm, skin hoặc số điểm học hợp lệ',
  )
export type AdminGrantPetItemInput = z.infer<typeof adminGrantPetItemSchema>
