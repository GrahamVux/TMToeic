import {
  PET_RARITIES,
  PET_SPECIES,
  applyPetXp,
  computeCollectionScore,
  computePetPower,
  effectivePetDisplayStage,
  effectivePetSkin,
  normalizeHonorRewardConfig,
  normalizePetAssetBase,
  petItemIconUrl,
  petManifestUrl,
  petModelFilename,
  petModelUrl,
  petThumbFilename,
  petThumbUrl,
  xpForNextLevel,
} from '@toeic/shared'
import { describe, expect, it } from 'vitest'

describe('Pet domain rules', () => {
  it('defines 22 species with 3 growth stages each (66 3D forms)', () => {
    expect(PET_SPECIES).toHaveLength(22)
    const expectedCounts = { COMMON: 5, RARE: 6, EPIC: 6, LEGENDARY: 5 } as const
    for (const rarity of PET_RARITIES) {
      expect(PET_SPECIES.filter((sp) => sp.rarity === rarity)).toHaveLength(expectedCounts[rarity])
    }
    const filenames = PET_SPECIES.flatMap((sp) => sp.stages.map((st) => petModelFilename(sp.id, st.stage)))
    expect(filenames).toHaveLength(66)
    expect(new Set(filenames).size).toBe(66)

    const thumbNames = PET_SPECIES.flatMap((sp) => sp.stages.map((st) => petThumbFilename(sp.id, st.stage)))
    expect(thumbNames).toHaveLength(66)
    expect(new Set(thumbNames).size).toBe(66)
    expect(thumbNames.every((name) => name.endsWith('.webp'))).toBe(true)
  })

  it('normalizes pet asset base URLs and builds model, thumbnail, and manifest URLs', () => {
    expect(normalizePetAssetBase(undefined)).toBe('/pets')
    expect(normalizePetAssetBase('')).toBe('/pets')
    expect(normalizePetAssetBase('   ')).toBe('/pets')
    expect(normalizePetAssetBase('/')).toBe('/pets')
    expect(normalizePetAssetBase('///')).toBe('/pets')
    expect(normalizePetAssetBase('https://assets.example.com/pets/')).toBe('https://assets.example.com/pets')
    expect(normalizePetAssetBase('https://assets.example.com/pets///')).toBe('https://assets.example.com/pets')

    expect(petThumbUrl('sprout-slime', 3)).toBe('/pets/thumbs/sprout-slime-stage-3.webp')
    expect(petModelUrl('sprout-slime', 3)).toBe('/pets/models/sprout-slime-stage-3.glb')
    expect(petManifestUrl()).toBe('/pets/models/manifest.json')

    const cdn = 'https://assets.example.com/pets/v1/'
    expect(petThumbUrl('ember-fox', 2, cdn)).toBe('https://assets.example.com/pets/v1/thumbs/ember-fox-stage-2.webp')
    expect(petModelUrl('ember-fox', 2, cdn)).toBe('https://assets.example.com/pets/v1/models/ember-fox-stage-2.glb')
    expect(petManifestUrl(cdn)).toBe('https://assets.example.com/pets/v1/models/manifest.json')
    expect(petItemIconUrl('food-rare')).toBe('/pets/items/food-rare.webp')
    expect(petItemIconUrl('egg-legendary', cdn)).toBe('https://assets.example.com/pets/v1/items/egg-legendary.webp')
  })

  it('computes pet power and collection score accurately', () => {
    const p1 = { level: 10, stage: 2, rarity: 'RARE' as const, equippedSkinId: 'none' }
    // 10*10 + 2*80 + 120 + 0 = 380
    expect(computePetPower(p1)).toBe(380)
    const p2 = { level: 25, stage: 3, rarity: 'LEGENDARY' as const, equippedSkinId: 'skin-center-top1' }
    // 25*10 + 3*80 + 450 + 50 = 990
    expect(computePetPower(p2)).toBe(990)
    expect(computeCollectionScore([p1, p2])).toBe(1370)
  })

  it('levels up pets cleanly and caps at level 50', () => {
    expect(xpForNextLevel(1)).toBe(40)
    const r1 = applyPetXp(1, 0, 100)
    expect(r1.level).toBe(3)
    expect(r1.xp).toBe(0)
    expect(r1.leveledUp).toBe(true)

    const max = applyPetXp(49, 0, 50_000)
    expect(max.level).toBe(50)
    expect(max.xp).toBe(0)
  })

  it('resolves pet skin expiry safely', () => {
    const now = new Date('2026-12-01T12:00:00Z')
    expect(effectivePetSkin('skin-center-top1', null, now)).toBe('skin-center-top1')
    expect(effectivePetSkin('skin-class-top1', new Date('2026-12-08T12:00:00Z'), now)).toBe('skin-class-top1')
    expect(effectivePetSkin('skin-class-top1', new Date('2026-11-30T12:00:00Z'), now)).toBe('none')
    expect(effectivePetSkin('none', null, now)).toBe('none')
  })

  it('clamps displayStage safely within unlocked evolution stages', () => {
    expect(effectivePetDisplayStage(3, null)).toBe(3)
    expect(effectivePetDisplayStage(3, 1)).toBe(1)
    expect(effectivePetDisplayStage(3, 2)).toBe(2)
    expect(effectivePetDisplayStage(2, 3)).toBe(2)
    expect(effectivePetDisplayStage(1, 0)).toBe(1)
    expect(effectivePetDisplayStage(Number.NaN, Number.NaN)).toBe(1)
  })

  it('normalizes legacy 2-period honor configs without pet fields cleanly', () => {
    const legacy = {
      class: {
        week: [
          { place: 1, points: 111, frameId: 'class-top1' },
          { place: 2, points: 77, frameId: 'class-top2' },
          { place: 3, points: 33, frameId: 'class-top3' },
        ],
        month: [
          { place: 1, points: 300, frameId: 'class-top1' },
          { place: 2, points: 200, frameId: 'class-top2' },
          { place: 3, points: 100, frameId: 'class-top3' },
        ],
      },
      center: {
        week: [
          { place: 1, points: 250, frameId: 'center-top1' },
          { place: 2, points: 150, frameId: 'center-top2' },
          { place: 3, points: 100, frameId: 'center-top3' },
        ],
        month: [
          { place: 1, points: 800, frameId: 'center-top1' },
          { place: 2, points: 500, frameId: 'center-top2' },
          { place: 3, points: 300, frameId: 'center-top3' },
        ],
      },
    }
    const normalized = normalizeHonorRewardConfig(legacy)
    expect(normalized.class.week[0]!.points).toBe(111)
    expect(normalized.class.week[0]!.petSkinId).toBe('skin-class-top1')
    expect(normalized.class.week[0]!.petEggId).toBe('egg-rare')
    expect(normalized.center.year[0]!.petEggId).toBe('egg-legendary')
  })
})
