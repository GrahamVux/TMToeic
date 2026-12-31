import { Inject, Injectable } from '@nestjs/common'
import {
  DUPLICATE_HATCH_REWARDS,
  INCUBATOR_PROGRESS_WEIGHTS,
  PET_EGGS,
  PET_EVOLUTION_REQUIREMENTS,
  PET_EVO_STONE_ID,
  PET_INVENTORY_ITEM_IDS,
  PET_MAX_LEVEL,
  PET_QUESTS,
  PET_SHOP_ITEMS,
  PET_SKINS,
  PET_SPECIES,
  applyPetXp,
  effectivePetDisplayStage,
  effectivePetSkin,
  getPetEggDef,
  getPetFoodDef,
  getPetItemLabel,
  getPetSpeciesDef,
  xpForNextLevel,
  type AdminGrantPetItemInput,
  type AdminPetQuestDto,
  type AdminUpsertPetQuestInput,
  type BuyPetShopInput,
  type ClaimPetQuestInput,
  type EquipPetInput,
  type EquipPetSkinInput,
  type EquipPetStageInput,
  type EvolvePetInput,
  type FeedPetInput,
  type HatchIncubatorInput,
  type HatchResultDto,
  type IncubatorSlotDto,
  type PetEggId,
  type PetInventoryItemId,
  type PetQuestCycle,
  type PetQuestDto,
  type PetQuestMetric,
  type PetQuestReward,
  type PetRarity,
  type PetSkinId,
  type PetSpeciesId,
  type PetStage,
  type PetStateDto,
  type Role,
  type StartIncubateInput,
  type UserPetDto,
} from '@toeic/shared'
import { randomUUID } from 'node:crypto'
import { and, asc, eq, gte, sql } from 'drizzle-orm'
import { AuditService } from '../audit/audit.service'
import { AppException } from '../common/app-exception'
import { DB, type Db } from '../db/database.module'
import {
  classMembers,
  classTeachers,
  petQuestDefinitions,
  rewardPointLedger,
  userPetIncubators,
  userPetInventory,
  userPetQuestClaims,
  userPetShopPurchases,
  userPetSkins,
  userPets,
  users,
} from '../db/schema'

const TZ = 'Asia/Ho_Chi_Minh'
const TZ_SQL = sql.raw(`'${TZ}'`)
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

type Rows<T> = { rows: T[] }
type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0]

function localDay(d: Date): string {
  return dayFormat.format(d)
}

function weekStartDay(now: Date): string {
  const today = localDay(now)
  const dt = new Date(`${today}T00:00:00Z`)
  const dow = dt.getUTCDay()
  const diffToMon = dow === 0 ? 6 : dow - 1
  dt.setUTCDate(dt.getUTCDate() - diffToMon)
  return dt.toISOString().slice(0, 10)
}

function startOfLocalDay(day: string): Date {
  return new Date(`${day}T00:00:00+07:00`)
}

function rollSpeciesFromEgg(eggId: PetEggId): PetSpeciesId {
  const egg = getPetEggDef(eggId)!
  const entries = (Object.entries(egg.dropWeights) as Array<[PetRarity, number]>).filter(([, w]) => w > 0)
  const total = entries.reduce((sum, [, w]) => sum + w, 0)
  let r = Math.random() * total
  let chosenRarity: PetRarity = entries[0]![0]
  for (const [rarity, weight] of entries) {
    r -= weight
    if (r <= 0) {
      chosenRarity = rarity
      break
    }
  }
  const pool = PET_SPECIES.filter((s) => s.rarity === chosenRarity)
  return pool[Math.floor(Math.random() * pool.length)]!.id
}

@Injectable()
export class PetsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async getState(userId: string, now = new Date(), role?: Role): Promise<PetStateDto> {
    if (role === 'ADMIN') {
      await this.ensureAdminAllPets(userId, now)
    }

    const today = localDay(now)
    const weekKey = weekStartDay(now)

    const [userRows, invRows, petRows, incRows, skinRows, claimRows, shopRows, questDefs] = await Promise.all([
      this.db.select({ rewardPoints: users.rewardPoints }).from(users).where(eq(users.id, userId)).limit(1),
      this.db.select().from(userPetInventory).where(eq(userPetInventory.userId, userId)),
      this.db.select().from(userPets).where(eq(userPets.userId, userId)).orderBy(asc(userPets.hatchedAt)),
      this.db.select().from(userPetIncubators).where(eq(userPetIncubators.userId, userId)).orderBy(asc(userPetIncubators.slotIndex)),
      this.db.select().from(userPetSkins).where(eq(userPetSkins.userId, userId)),
      this.db
        .select()
        .from(userPetQuestClaims)
        .where(eq(userPetQuestClaims.userId, userId)),
      this.db
        .select()
        .from(userPetShopPurchases)
        .where(and(eq(userPetShopPurchases.userId, userId), eq(userPetShopPurchases.weekKey, weekKey))),
      this.loadActiveQuestDefinitions(now),
    ])

    const rewardPoints = Number(userRows[0]?.rewardPoints ?? 0)
    const inventory = Object.fromEntries(PET_INVENTORY_ITEM_IDS.map((id) => [id, 0])) as Record<PetInventoryItemId, number>
    for (const row of invRows) {
      if ((PET_INVENTORY_ITEM_IDS as readonly string[]).includes(row.itemId)) {
        inventory[row.itemId as PetInventoryItemId] = Math.max(0, row.quantity)
      }
    }

    const skinExpiryMap = new Map<string, Date | null>()
    const unlockedSkins = skinRows
      .filter((s) => !s.expiresAt || s.expiresAt.getTime() > now.getTime())
      .map((s) => {
        skinExpiryMap.set(s.skinId, s.expiresAt ?? null)
        return {
          skinId: s.skinId as PetSkinId,
          unlockedAt: s.unlockedAt.toISOString(),
          expiresAt: s.expiresAt ? s.expiresAt.toISOString() : null,
        }
      })

    const pets: UserPetDto[] = petRows.map((p) => {
      const hasSkin = skinExpiryMap.has(p.equippedSkinId)
      const equippedSkinId = hasSkin ? effectivePetSkin(p.equippedSkinId, skinExpiryMap.get(p.equippedSkinId), now) : 'none'
      return {
        id: p.id,
        speciesId: p.speciesId as PetSpeciesId,
        nickname: p.nickname,
        level: p.level,
        xp: p.xp,
        xpToNext: p.level >= PET_MAX_LEVEL ? null : xpForNextLevel(p.level),
        stage: p.stage as PetStage,
        displayStage: effectivePetDisplayStage(p.stage, p.displayStage),
        isActive: p.isActive,
        equippedSkinId,
        hatchedAt: p.hatchedAt.toISOString(),
      }
    })

    const activePet = pets.find((p) => p.isActive) ?? pets[0] ?? null

    const incubators: IncubatorSlotDto[] = await Promise.all(
      incRows.map(async (slot) => {
        const studyPts = await this.computeStudyProgressSince(userId, slot.startedAt)
        const progressPoints = Math.min(slot.requiredPoints, studyPts + slot.bonusPoints)
        return {
          id: slot.id,
          slotIndex: slot.slotIndex,
          eggId: slot.eggId as PetEggId,
          requiredPoints: slot.requiredPoints,
          progressPoints,
          readyToHatch: progressPoints >= slot.requiredPoints,
          startedAt: slot.startedAt.toISOString(),
        }
      }),
    )

    const claimedSet = new Set(claimRows.map((c) => `${c.questId}:${c.cycleKey}`))
    const metricsCache = new Map<string, Record<PetQuestMetric, number>>()
    const getWindowMetrics = async (q: QuestDefRow) => {
      const { startIso, endIso } = this.questWindowFor(q, today, weekKey)
      const cacheKey = `${startIso ?? ''}|${endIso ?? ''}`
      let cached = metricsCache.get(cacheKey)
      if (!cached) {
        cached = await this.computeMetricsForWindow(userId, startIso, endIso)
        metricsCache.set(cacheKey, cached)
      }
      return cached
    }

    const quests: PetQuestDto[] = []
    for (const q of questDefs) {
      const cycleKey = this.cycleKeyFor(q.cycle, today, weekKey)
      const metrics = q.metric === 'CHECK_IN' ? null : await getWindowMetrics(q)
      const progress = q.metric === 'CHECK_IN' ? q.target : (metrics?.[q.metric] ?? 0)
      const claimed = claimedSet.has(`${q.id}:${cycleKey}`)
      quests.push({
        id: q.id,
        cycle: q.cycle,
        metric: q.metric,
        isBuiltin: q.isBuiltin,
        enabled: q.enabled,
        title: q.title,
        description: q.description,
        progress: Math.min(progress, q.target),
        target: q.target,
        unitLabel: q.unitLabel,
        claimed,
        claimable: !claimed && progress >= q.target,
        rewards: q.rewards,
        rewardPetXp: q.rewardPetXp,
        rewardPoints: q.rewardPoints,
        startsAt: q.startsAt ? q.startsAt.toISOString() : null,
        endsAt: q.endsAt ? q.endsAt.toISOString() : null,
      })
    }

    const boughtMap = new Map(shopRows.map((r) => [r.itemId, r.quantity]))
    const shop = PET_SHOP_ITEMS.map((item) => {
      const boughtThisWeek = boughtMap.get(item.itemId) ?? 0
      return {
        ...item,
        boughtThisWeek,
        remainingThisWeek: item.weeklyLimit === null ? null : Math.max(0, item.weeklyLimit - boughtThisWeek),
      }
    })

    return { rewardPoints, inventory, pets, activePet, incubators, unlockedSkins, quests, shop }
  }

  async startIncubate(userId: string, input: StartIncubateInput): Promise<PetStateDto> {
    const egg = getPetEggDef(input.eggId)
    if (!egg) throw new AppException('VALIDATION_FAILED', 'Loại trứng không hợp lệ', 400)

    await this.db.transaction(async (tx) => {
      const [existingSlot] = await tx
        .select({ id: userPetIncubators.id })
        .from(userPetIncubators)
        .where(and(eq(userPetIncubators.userId, userId), eq(userPetIncubators.slotIndex, input.slotIndex)))
        .limit(1)
      if (existingSlot) {
        throw new AppException('CONFLICT', 'Ổ ấp này đang có trứng.', 409)
      }

      const [deducted] = await tx
        .update(userPetInventory)
        .set({ quantity: sql`${userPetInventory.quantity} - 1`, updatedAt: new Date() })
        .where(and(eq(userPetInventory.userId, userId), eq(userPetInventory.itemId, input.eggId), gte(userPetInventory.quantity, 1)))
        .returning()
      if (!deducted) {
        throw new AppException('VALIDATION_FAILED', `Bạn không có ${egg.name} trong kho.`, 400)
      }

      await tx.insert(userPetIncubators).values({
        userId,
        slotIndex: input.slotIndex,
        eggId: egg.id,
        requiredPoints: egg.hatchRequiredPoints,
        startedAt: new Date(),
        bonusPoints: 0,
      })
    })

    return this.getState(userId)
  }

  async hatchIncubator(userId: string, input: HatchIncubatorInput): Promise<HatchResultDto> {
    const [slot] = await this.db
      .select()
      .from(userPetIncubators)
      .where(and(eq(userPetIncubators.id, input.incubatorId), eq(userPetIncubators.userId, userId)))
      .limit(1)
    if (!slot) throw new AppException('NOT_FOUND', 'Không tìm thấy ổ ấp.', 404)

    const studyPts = await this.computeStudyProgressSince(userId, slot.startedAt)
    const totalPts = studyPts + slot.bonusPoints
    if (totalPts < slot.requiredPoints) {
      throw new AppException(
        'VALIDATION_FAILED',
        `Trứng chưa đủ tiến độ học để nở (${totalPts}/${slot.requiredPoints} điểm học).`,
        400,
      )
    }

    const eggId = slot.eggId as PetEggId
    const speciesId = rollSpeciesFromEgg(eggId)
    const species = getPetSpeciesDef(speciesId)
    const now = new Date()

    return this.db.transaction(async (tx) => {
      const [removed] = await tx
        .delete(userPetIncubators)
        .where(and(eq(userPetIncubators.id, input.incubatorId), eq(userPetIncubators.userId, userId)))
        .returning()
      if (!removed) {
        throw new AppException('CONFLICT', 'Trứng đã được ấp nở trước đó.', 409)
      }

      const [existingPet] = await tx
        .select()
        .from(userPets)
        .where(and(eq(userPets.userId, userId), eq(userPets.speciesId, speciesId)))
        .limit(1)

      if (existingPet) {
        const dup = DUPLICATE_HATCH_REWARDS[species.rarity]
        const next = applyPetXp(existingPet.level, existingPet.xp, dup.xp)
        const [updated] = await tx
          .update(userPets)
          .set({ level: next.level, xp: next.xp, updatedAt: now })
          .where(eq(userPets.id, existingPet.id))
          .returning()
        await this.grantInventoryTx(tx, userId, dup.foodId, dup.foodQty, now)
        return {
          outcome: 'DUPLICATE',
          eggId,
          speciesId,
          pet: {
            id: updated!.id,
            speciesId: updated!.speciesId as PetSpeciesId,
            nickname: updated!.nickname,
            level: updated!.level,
            xp: updated!.xp,
            xpToNext: updated!.level >= PET_MAX_LEVEL ? null : xpForNextLevel(updated!.level),
            stage: updated!.stage as PetStage,
            displayStage: effectivePetDisplayStage(updated!.stage, updated!.displayStage),
            isActive: updated!.isActive,
            equippedSkinId: updated!.equippedSkinId as PetSkinId,
            hatchedAt: updated!.hatchedAt.toISOString(),
          },
          bonusXp: dup.xp,
          bonusFoodId: dup.foodId,
          bonusFoodQty: dup.foodQty,
        }
      }

      const [hasActive] = await tx
        .select({ id: userPets.id })
        .from(userPets)
        .where(and(eq(userPets.userId, userId), eq(userPets.isActive, true)))
        .limit(1)

      const [created] = await tx
        .insert(userPets)
        .values({
          userId,
          speciesId,
          level: 1,
          xp: 0,
          stage: 1,
          isActive: !hasActive,
          equippedSkinId: 'none',
          hatchedAt: now,
          updatedAt: now,
        })
        .returning()

      return {
        outcome: 'NEW',
        eggId,
        speciesId,
        pet: {
          id: created!.id,
          speciesId: created!.speciesId as PetSpeciesId,
          nickname: created!.nickname,
          level: created!.level,
          xp: created!.xp,
          xpToNext: xpForNextLevel(created!.level),
          stage: created!.stage as PetStage,
          displayStage: effectivePetDisplayStage(created!.stage, created!.displayStage),
          isActive: created!.isActive,
          equippedSkinId: 'none',
          hatchedAt: created!.hatchedAt.toISOString(),
        },
        bonusXp: 0,
        bonusFoodId: null,
        bonusFoodQty: 0,
      }
    })
  }

  async feedPet(userId: string, input: FeedPetInput): Promise<PetStateDto> {
    const food = getPetFoodDef(input.foodId)
    if (!food) throw new AppException('VALIDATION_FAILED', 'Thức ăn không hợp lệ.', 400)

    await this.db.transaction(async (tx) => {
      const [pet] = await tx
        .select()
        .from(userPets)
        .where(and(eq(userPets.id, input.petId), eq(userPets.userId, userId)))
        .limit(1)
      if (!pet) throw new AppException('NOT_FOUND', 'Không tìm thấy Pet.', 404)
      if (pet.level >= PET_MAX_LEVEL) {
        throw new AppException('VALIDATION_FAILED', 'Pet đã đạt cấp độ tối đa.', 400)
      }

      const [deducted] = await tx
        .update(userPetInventory)
        .set({ quantity: sql`${userPetInventory.quantity} - ${input.quantity}`, updatedAt: new Date() })
        .where(and(eq(userPetInventory.userId, userId), eq(userPetInventory.itemId, food.id), gte(userPetInventory.quantity, input.quantity)))
        .returning()
      if (!deducted) {
        throw new AppException('VALIDATION_FAILED', `Không đủ ${food.name} trong kho.`, 400)
      }

      const next = applyPetXp(pet.level, pet.xp, food.xp * input.quantity)
      await tx
        .update(userPets)
        .set({ level: next.level, xp: next.xp, updatedAt: new Date() })
        .where(eq(userPets.id, pet.id))
    })

    return this.getState(userId)
  }

  async evolvePet(userId: string, input: EvolvePetInput): Promise<PetStateDto> {
    await this.db.transaction(async (tx) => {
      const [pet] = await tx
        .select()
        .from(userPets)
        .where(and(eq(userPets.id, input.petId), eq(userPets.userId, userId)))
        .limit(1)
      if (!pet) throw new AppException('NOT_FOUND', 'Không tìm thấy Pet.', 404)
      if (pet.stage >= 3) {
        throw new AppException('VALIDATION_FAILED', 'Pet đã đạt bậc tiến hóa tối đa.', 400)
      }
      const nextStage = (pet.stage + 1) as 2 | 3
      const req = PET_EVOLUTION_REQUIREMENTS[nextStage]
      if (pet.level < req.minLevel) {
        throw new AppException('VALIDATION_FAILED', `Cần đạt cấp ${req.minLevel} để tiến hóa bậc ${nextStage}.`, 400)
      }

      const [deducted] = await tx
        .update(userPetInventory)
        .set({ quantity: sql`${userPetInventory.quantity} - ${req.stones}`, updatedAt: new Date() })
        .where(and(eq(userPetInventory.userId, userId), eq(userPetInventory.itemId, PET_EVO_STONE_ID), gte(userPetInventory.quantity, req.stones)))
        .returning()
      if (!deducted) {
        throw new AppException('VALIDATION_FAILED', `Cần ${req.stones} Đá Tiến Hóa để tiến hóa bậc ${nextStage}.`, 400)
      }

      await tx
        .update(userPets)
        .set({ stage: nextStage, displayStage: null, updatedAt: new Date() })
        .where(eq(userPets.id, pet.id))
    })

    return this.getState(userId)
  }

  async setActivePet(userId: string, input: EquipPetInput): Promise<PetStateDto> {
    await this.db.transaction(async (tx) => {
      const [pet] = await tx
        .select({ id: userPets.id })
        .from(userPets)
        .where(and(eq(userPets.id, input.petId), eq(userPets.userId, userId)))
        .limit(1)
      if (!pet) throw new AppException('NOT_FOUND', 'Không tìm thấy Pet.', 404)

      await tx.update(userPets).set({ isActive: false }).where(and(eq(userPets.userId, userId), eq(userPets.isActive, true)))
      const patch: Partial<typeof userPets.$inferInsert> = { isActive: true, updatedAt: new Date() }
      if (input.nickname !== undefined) {
        patch.nickname = input.nickname && input.nickname.trim().length > 0 ? input.nickname.trim() : null
      }
      await tx.update(userPets).set(patch).where(eq(userPets.id, input.petId))
    })

    return this.getState(userId)
  }

  async equipSkin(userId: string, input: EquipPetSkinInput): Promise<PetStateDto> {
    const now = new Date()
    const [pet] = await this.db
      .select({ id: userPets.id })
      .from(userPets)
      .where(and(eq(userPets.id, input.petId), eq(userPets.userId, userId)))
      .limit(1)
    if (!pet) throw new AppException('NOT_FOUND', 'Không tìm thấy Pet.', 404)

    if (input.skinId !== 'none') {
      const [owned] = await this.db
        .select()
        .from(userPetSkins)
        .where(and(eq(userPetSkins.userId, userId), eq(userPetSkins.skinId, input.skinId)))
        .limit(1)
      if (!owned || effectivePetSkin(owned.skinId, owned.expiresAt, now) === 'none') {
        throw new AppException('FORBIDDEN', 'Bạn chưa sở hữu hoặc skin này đã hết hạn.', 403)
      }
    }

    await this.db
      .update(userPets)
      .set({ equippedSkinId: input.skinId, updatedAt: now })
      .where(eq(userPets.id, input.petId))

    return this.getState(userId, now)
  }

  async setDisplayStage(userId: string, input: EquipPetStageInput): Promise<PetStateDto> {
    const now = new Date()
    const [pet] = await this.db
      .select({ id: userPets.id, stage: userPets.stage })
      .from(userPets)
      .where(and(eq(userPets.id, input.petId), eq(userPets.userId, userId)))
      .limit(1)
    if (!pet) throw AppException.notFound('Không tìm thấy Pet.')
    if (input.displayStage > pet.stage) {
      throw AppException.badRequest('Pet chưa tiến hóa đến bậc ngoại hình này.')
    }

    await this.db
      .update(userPets)
      .set({
        displayStage: input.displayStage === pet.stage ? null : input.displayStage,
        updatedAt: now,
      })
      .where(eq(userPets.id, input.petId))

    return this.getState(userId, now)
  }

  async claimQuest(userId: string, input: ClaimPetQuestInput): Promise<PetStateDto> {
    const now = new Date()
    const quest = await this.findQuestDefinition(input.questId)
    if (!quest || !quest.enabled) throw new AppException('NOT_FOUND', 'Nhiệm vụ không tồn tại hoặc đã tạm tắt.', 404)
    if (quest.cycle === 'EVENT') {
      if (quest.startsAt && quest.startsAt.getTime() > now.getTime()) {
        throw new AppException('VALIDATION_FAILED', 'Nhiệm vụ sự kiện chưa bắt đầu.', 400)
      }
      if (quest.endsAt && quest.endsAt.getTime() < now.getTime()) {
        throw new AppException('VALIDATION_FAILED', 'Nhiệm vụ sự kiện đã kết thúc.', 400)
      }
    }

    const today = localDay(now)
    const weekKey = weekStartDay(now)
    const cycleKey = this.cycleKeyFor(quest.cycle, today, weekKey)

    let progress = quest.target
    if (quest.metric !== 'CHECK_IN') {
      const { startIso, endIso } = this.questWindowFor(quest, today, weekKey)
      const metrics = await this.computeMetricsForWindow(userId, startIso, endIso)
      progress = metrics[quest.metric] ?? 0
    }
    if (progress < quest.target) {
      throw new AppException('VALIDATION_FAILED', `Chưa hoàn thành nhiệm vụ (${progress}/${quest.target}).`, 400)
    }

    await this.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(userPetQuestClaims)
        .values({ userId, questId: quest.id, cycleKey, claimedAt: now })
        .onConflictDoNothing({ target: [userPetQuestClaims.userId, userPetQuestClaims.questId, userPetQuestClaims.cycleKey] })
        .returning({ questId: userPetQuestClaims.questId })
      if (!inserted) {
        throw new AppException('CONFLICT', 'Bạn đã nhận thưởng nhiệm vụ này rồi.', 409)
      }

      for (const r of quest.rewards) {
        await this.grantInventoryTx(tx, userId, r.itemId, r.quantity, now)
      }

      if (quest.rewardPetXp > 0) {
        const ownedPets = await tx
          .select()
          .from(userPets)
          .where(eq(userPets.userId, userId))
          .orderBy(asc(userPets.hatchedAt))
        const targetPet = ownedPets.find((p) => p.isActive) ?? ownedPets[0] ?? null
        if (targetPet && targetPet.level < PET_MAX_LEVEL) {
          const next = applyPetXp(targetPet.level, targetPet.xp, quest.rewardPetXp)
          await tx
            .update(userPets)
            .set({ level: next.level, xp: next.xp, updatedAt: now })
            .where(eq(userPets.id, targetPet.id))
        } else {
          // No pet yet or active pet already Lv.50: convert into food-common (+25 EXP each).
          const qty = Math.max(1, Math.ceil(quest.rewardPetXp / 25))
          await this.grantInventoryTx(tx, userId, 'food-common', qty, now)
        }
      }

      if (quest.rewardPoints > 0) {
        await tx
          .update(users)
          .set({ rewardPoints: sql`${users.rewardPoints} + ${quest.rewardPoints}`, updatedAt: now })
          .where(eq(users.id, userId))
        await tx.insert(rewardPointLedger).values({
          userId,
          delta: quest.rewardPoints,
          reason: `Hoàn thành nhiệm vụ "${quest.title}"`,
          source: 'PET_QUEST',
          createdAt: now,
        })
      }
    })

    return this.getState(userId, now)
  }

  async adminListQuests(): Promise<AdminPetQuestDto[]> {
    const rows = await this.db
      .select()
      .from(petQuestDefinitions)
      .orderBy(asc(petQuestDefinitions.sortOrder), asc(petQuestDefinitions.createdAt))
    if (rows.length === 0) {
      const now = new Date()
      return PET_QUESTS.map((q) => ({
        id: q.id,
        isBuiltin: true,
        enabled: true,
        cycle: q.cycle,
        metric: q.metric,
        title: q.title,
        description: q.description,
        target: q.target,
        unitLabel: q.unitLabel,
        rewards: [...q.rewards],
        rewardPetXp: q.rewardPetXp,
        rewardPoints: q.rewardPoints,
        startsAt: null,
        endsAt: null,
        sortOrder: q.sortOrder,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }))
    }
    return rows.map((r) => this.toAdminQuestDto(r))
  }

  async adminCreateQuest(actorId: string, input: AdminUpsertPetQuestInput, ip?: string): Promise<AdminPetQuestDto> {
    const id = `custom-${randomUUID().slice(0, 8)}`
    const now = new Date()
    const [row] = await this.db
      .insert(petQuestDefinitions)
      .values({
        id,
        isBuiltin: false,
        enabled: input.enabled,
        cycle: input.cycle,
        metric: input.metric,
        title: input.title,
        description: input.description,
        target: input.metric === 'CHECK_IN' ? 1 : input.target,
        unitLabel: input.unitLabel,
        rewards: input.rewards,
        rewardPetXp: input.rewardPetXp,
        rewardPoints: input.rewardPoints,
        startsAt: input.startsAt ? new Date(input.startsAt) : null,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
        sortOrder: input.sortOrder,
        createdBy: actorId,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    await this.audit.log({
      action: 'PET_QUEST_CREATED',
      actorId,
      entityType: 'pet_quest',
      entityId: id,
      metadata: { title: input.title, cycle: input.cycle, metric: input.metric, rewardPetXp: input.rewardPetXp, rewardPoints: input.rewardPoints },
      ip,
    })
    return this.toAdminQuestDto(row)
  }

  async adminUpdateQuest(actorId: string, id: string, input: AdminUpsertPetQuestInput, ip?: string): Promise<AdminPetQuestDto> {
    const [existing] = await this.db.select().from(petQuestDefinitions).where(eq(petQuestDefinitions.id, id)).limit(1)
    if (!existing) throw AppException.notFound('Không tìm thấy nhiệm vụ Pet.')
    const now = new Date()
    const [row] = await this.db
      .update(petQuestDefinitions)
      .set({
        enabled: input.enabled,
        cycle: input.cycle,
        metric: input.metric,
        title: input.title,
        description: input.description,
        target: input.metric === 'CHECK_IN' ? 1 : input.target,
        unitLabel: input.unitLabel,
        rewards: input.rewards,
        rewardPetXp: input.rewardPetXp,
        rewardPoints: input.rewardPoints,
        startsAt: input.startsAt ? new Date(input.startsAt) : null,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
        sortOrder: input.sortOrder,
        updatedAt: now,
      })
      .where(eq(petQuestDefinitions.id, id))
      .returning()
    await this.audit.log({
      action: 'PET_QUEST_UPDATED',
      actorId,
      entityType: 'pet_quest',
      entityId: id,
      metadata: { title: input.title, enabled: input.enabled, cycle: input.cycle, metric: input.metric },
      ip,
    })
    return this.toAdminQuestDto(row)
  }

  async adminDeleteQuest(actorId: string, id: string, ip?: string): Promise<void> {
    const [existing] = await this.db.select().from(petQuestDefinitions).where(eq(petQuestDefinitions.id, id)).limit(1)
    if (!existing) throw AppException.notFound('Không tìm thấy nhiệm vụ Pet.')
    if (existing.isBuiltin) {
      throw AppException.badRequest('Không thể xóa nhiệm vụ mặc định. Hãy tắt (vô hiệu hóa) nếu muốn ẩn khỏi học viên.')
    }
    await this.db.delete(petQuestDefinitions).where(eq(petQuestDefinitions.id, id))
    await this.audit.log({
      action: 'PET_QUEST_DELETED',
      actorId,
      entityType: 'pet_quest',
      entityId: id,
      metadata: { title: existing.title },
      ip,
    })
  }

  async buyShopItem(userId: string, input: BuyPetShopInput): Promise<PetStateDto> {
    const catalog = PET_SHOP_ITEMS.find((i) => i.itemId === input.itemId)
    if (!catalog) throw new AppException('NOT_FOUND', 'Vật phẩm không có trong shop.', 404)

    const now = new Date()
    const weekKey = weekStartDay(now)
    const totalCost = catalog.pricePoints * input.quantity

    await this.db.transaction(async (tx) => {
      const [debited] = await tx
        .update(users)
        .set({ rewardPoints: sql`${users.rewardPoints} - ${totalCost}`, updatedAt: now })
        .where(and(eq(users.id, userId), gte(users.rewardPoints, totalCost)))
        .returning({ rewardPoints: users.rewardPoints })
      if (!debited) {
        throw new AppException('VALIDATION_FAILED', 'Không đủ điểm thưởng để đổi vật phẩm này.', 400)
      }

      if (catalog.weeklyLimit !== null) {
        const res = (await tx.execute(sql`
          insert into user_pet_shop_purchases (user_id, item_id, week_key, quantity, updated_at)
          values (${userId}, ${catalog.itemId}, ${weekKey}, ${input.quantity}, ${now})
          on conflict (user_id, item_id, week_key) do update
            set quantity = user_pet_shop_purchases.quantity + ${input.quantity},
                updated_at = ${now}
            where user_pet_shop_purchases.quantity + ${input.quantity} <= ${catalog.weeklyLimit}
          returning quantity
        `)) as unknown as Rows<{ quantity: number }>
        if (res.rows.length === 0 || Number(res.rows[0]!.quantity) > catalog.weeklyLimit) {
          throw new AppException('VALIDATION_FAILED', `Vật phẩm này chỉ được mua tối đa ${catalog.weeklyLimit} lượt mỗi tuần.`, 400)
        }
      }

      await tx.insert(rewardPointLedger).values({
        userId,
        delta: -totalCost,
        reason: `Đổi ${input.quantity}× ${getPetItemLabel(catalog.itemId)} tại Shop Pet`,
        source: 'PET_SHOP',
        createdAt: now,
      })

      await this.grantInventoryTx(tx, userId, catalog.itemId, input.quantity, now)
    })

    return this.getState(userId, now)
  }

  async adminGrant(actor: { id: string; role: Role }, input: AdminGrantPetItemInput, ip?: string) {
    const [target] = await this.db
      .select({ id: users.id, role: users.role, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1)
    if (!target || target.role !== 'STUDENT') {
      throw AppException.notFound('Chỉ có thể thưởng cho tài khoản học viên.')
    }

    if (actor.role === 'TEACHER') {
      if (input.kind !== 'STUDY_POINTS') {
        throw AppException.forbidden('Giáo viên chỉ có thể thưởng điểm học ấp trứng cho học viên.')
      }
      const [inClass] = await this.db
        .select({ userId: classMembers.userId })
        .from(classMembers)
        .innerJoin(classTeachers, eq(classTeachers.classId, classMembers.classId))
        .where(and(eq(classMembers.userId, target.id), eq(classTeachers.userId, actor.id)))
        .limit(1)
      if (!inClass) {
        throw AppException.forbidden('Bạn chỉ có thể thưởng cho học viên trong lớp mình phụ trách.')
      }
    }

    const now = new Date()
    await this.db.transaction(async (tx) => {
      if (input.kind === 'ITEM' && input.itemId) {
        await this.grantInventoryTx(tx, target.id, input.itemId, input.quantity, now)
      } else if (input.kind === 'SKIN' && input.skinId && input.skinId !== 'none') {
        const expiresAt = input.expiresDays ? new Date(now.getTime() + input.expiresDays * 86_400_000) : null
        await this.grantSkinTx(tx, target.id, input.skinId, expiresAt, now)
      } else if (input.kind === 'STUDY_POINTS' && input.studyPoints) {
        const updated = await tx
          .update(userPetIncubators)
          .set({ bonusPoints: sql`${userPetIncubators.bonusPoints} + ${input.studyPoints}` })
          .where(eq(userPetIncubators.userId, target.id))
          .returning({ id: userPetIncubators.id })
        if (updated.length === 0) {
          throw AppException.badRequest('Học viên hiện chưa đặt trứng nào trong ổ ấp.')
        }
      }
    })

    await this.audit.log({
      action: 'ADMIN_PET_GRANT',
      actorId: actor.id,
      entityType: 'user',
      entityId: target.id,
      metadata: {
        kind: input.kind,
        itemId: input.itemId,
        quantity: input.quantity,
        skinId: input.skinId,
        expiresDays: input.expiresDays,
        studyPoints: input.studyPoints,
        reason: input.reason,
      },
      ip,
    })

    return { ok: true, userId: target.id, fullName: target.fullName }
  }

  async grantInventoryTx(tx: DbTx, userId: string, itemId: PetInventoryItemId, quantity: number, now: Date) {
    if (quantity <= 0) return
    await tx
      .insert(userPetInventory)
      .values({ userId, itemId, quantity, updatedAt: now })
      .onConflictDoUpdate({
        target: [userPetInventory.userId, userPetInventory.itemId],
        set: {
          quantity: sql`${userPetInventory.quantity} + ${quantity}`,
          updatedAt: now,
        },
      })
  }

  async grantSkinTx(tx: DbTx, userId: string, skinId: PetSkinId, expiresAt: Date | null, now: Date) {
    if (skinId === 'none') return
    await tx
      .insert(userPetSkins)
      .values({ userId, skinId, unlockedAt: now, expiresAt })
      .onConflictDoUpdate({
        target: [userPetSkins.userId, userPetSkins.skinId],
        set: {
          unlockedAt: now,
          expiresAt: sql`case when ${userPetSkins.expiresAt} is null or excluded.expires_at is null then null else greatest(${userPetSkins.expiresAt}, excluded.expires_at) end`,
        },
      })
  }

  private async ensureAdminAllPets(userId: string, now: Date) {
    const [existingPets, existingSkins, existingInv] = await Promise.all([
      this.db.select({ id: userPets.id }).from(userPets).where(eq(userPets.userId, userId)),
      this.db.select({ skinId: userPetSkins.skinId }).from(userPetSkins).where(eq(userPetSkins.userId, userId)),
      this.db.select({ itemId: userPetInventory.itemId }).from(userPetInventory).where(eq(userPetInventory.userId, userId)).limit(1),
    ])

    const exclusiveSkins = PET_SKINS.filter((s) => s.id !== 'none')
    if (existingPets.length >= PET_SPECIES.length && existingSkins.length >= exclusiveSkins.length && existingInv.length > 0) {
      return
    }

    await this.db.transaction(async (tx) => {
      await tx
        .insert(userPets)
        .values(
          PET_SPECIES.map((sp) => ({
            userId,
            speciesId: sp.id,
            level: 30,
            xp: 0,
            stage: 3,
            isActive: false,
            equippedSkinId: sp.id === 'solar-dragon' ? 'skin-center-top1' : 'none',
            hatchedAt: now,
            updatedAt: now,
          })),
        )
        .onConflictDoNothing()

      await tx.execute(sql`
        update user_pets
        set is_active = true
        where user_id = ${userId}
          and species_id = 'solar-dragon'
          and not exists (
            select 1 from user_pets where user_id = ${userId} and is_active = true
          )
      `)

      await tx
        .insert(userPetSkins)
        .values(
          exclusiveSkins.map((sk) => ({
            userId,
            skinId: sk.id,
            unlockedAt: now,
            expiresAt: null,
          })),
        )
        .onConflictDoNothing()

      if (existingInv.length === 0) {
        await tx
          .insert(userPetInventory)
          .values(
            PET_INVENTORY_ITEM_IDS.map((itemId) => ({
              userId,
              itemId,
              quantity: itemId.startsWith('egg-') ? 5 : 10,
              updatedAt: now,
            })),
          )
          .onConflictDoNothing()
      }
    })
  }

  private async computeStudyProgressSince(userId: string, since: Date): Promise<number> {
    const sinceIso = since.toISOString()
    const [cardsRes, gamesRes, attemptsRes] = await Promise.all([
      this.db.execute(sql`
        select count(*)::int as n
        from card_reviews
        where user_id = ${userId}
          and updated_at >= ${sinceIso}::timestamptz
      `) as unknown as Promise<Rows<{ n: number }>>,
      this.db.execute(sql`
        select count(*)::int as n
        from vocab_game_logs
        where user_id = ${userId}
          and score > 0
          and played_at >= ${sinceIso}::timestamptz
      `) as unknown as Promise<Rows<{ n: number }>>,
      this.db.execute(sql`
        select
          count(*) filter (where assignment_id is null)::int as exams,
          count(*) filter (where assignment_id is not null)::int as assignments
        from attempts
        where user_id = ${userId}
          and status in ('SUBMITTED', 'EXPIRED')
          and (coalesce(correct_count, 0) + coalesce(incorrect_count, 0)) > 0
          and submitted_at >= ${sinceIso}::timestamptz
      `) as unknown as Promise<Rows<{ exams: number; assignments: number }>>,
    ])

    const cards = Number(cardsRes.rows[0]?.n ?? 0)
    const games = Number(gamesRes.rows[0]?.n ?? 0)
    const exams = Number(attemptsRes.rows[0]?.exams ?? 0)
    const assignments = Number(attemptsRes.rows[0]?.assignments ?? 0)

    return (
      cards * INCUBATOR_PROGRESS_WEIGHTS.flashcard +
      games * INCUBATOR_PROGRESS_WEIGHTS.vocabGame +
      exams * INCUBATOR_PROGRESS_WEIGHTS.examSubmit +
      assignments * INCUBATOR_PROGRESS_WEIGHTS.assignmentSubmit
    )
  }

  private toAdminQuestDto(r: typeof petQuestDefinitions.$inferSelect): AdminPetQuestDto {
    return {
      id: r.id,
      isBuiltin: r.isBuiltin,
      enabled: r.enabled,
      cycle: r.cycle as PetQuestCycle,
      metric: r.metric as PetQuestMetric,
      title: r.title,
      description: r.description,
      target: r.target,
      unitLabel: r.unitLabel,
      rewards: (r.rewards ?? []) as PetQuestReward[],
      rewardPetXp: r.rewardPetXp,
      rewardPoints: r.rewardPoints,
      startsAt: r.startsAt ? r.startsAt.toISOString() : null,
      endsAt: r.endsAt ? r.endsAt.toISOString() : null,
      sortOrder: r.sortOrder,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }
  }

  private cycleKeyFor(cycle: PetQuestCycle, today: string, weekKey: string): string {
    if (cycle === 'DAILY') return today
    if (cycle === 'WEEKLY') return weekKey
    return 'event'
  }

  private questWindowFor(q: QuestDefRow, today: string, weekKey: string): { startIso: string | null; endIso: string | null } {
    if (q.cycle === 'DAILY') return { startIso: startOfLocalDay(today).toISOString(), endIso: null }
    if (q.cycle === 'WEEKLY') return { startIso: startOfLocalDay(weekKey).toISOString(), endIso: null }
    return {
      startIso: q.startsAt ? q.startsAt.toISOString() : null,
      endIso: q.endsAt ? q.endsAt.toISOString() : null,
    }
  }

  private mapQuestRow(r: typeof petQuestDefinitions.$inferSelect): QuestDefRow {
    return {
      id: r.id,
      isBuiltin: r.isBuiltin,
      enabled: r.enabled,
      cycle: r.cycle as PetQuestCycle,
      metric: r.metric as PetQuestMetric,
      title: r.title,
      description: r.description,
      target: r.target,
      unitLabel: r.unitLabel,
      rewards: (r.rewards ?? []) as PetQuestReward[],
      rewardPetXp: r.rewardPetXp,
      rewardPoints: r.rewardPoints,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      sortOrder: r.sortOrder,
    }
  }

  private fallbackBuiltinQuests(): QuestDefRow[] {
    return PET_QUESTS.map((q) => ({
      id: q.id,
      isBuiltin: true,
      enabled: true,
      cycle: q.cycle,
      metric: q.metric,
      title: q.title,
      description: q.description,
      target: q.target,
      unitLabel: q.unitLabel,
      rewards: [...q.rewards],
      rewardPetXp: q.rewardPetXp,
      rewardPoints: q.rewardPoints,
      startsAt: null,
      endsAt: null,
      sortOrder: q.sortOrder,
    }))
  }

  private async loadActiveQuestDefinitions(now: Date): Promise<QuestDefRow[]> {
    const rows = await this.db
      .select()
      .from(petQuestDefinitions)
      .orderBy(asc(petQuestDefinitions.sortOrder), asc(petQuestDefinitions.createdAt))
    const all = rows.length > 0 ? rows.map((r) => this.mapQuestRow(r)) : this.fallbackBuiltinQuests()
    return all.filter((q) => {
      if (!q.enabled) return false
      if (q.cycle === 'EVENT') {
        if (q.startsAt && q.startsAt.getTime() > now.getTime()) return false
        if (q.endsAt && q.endsAt.getTime() < now.getTime()) return false
      }
      return true
    })
  }

  private async findQuestDefinition(id: string): Promise<QuestDefRow | null> {
    const [row] = await this.db.select().from(petQuestDefinitions).where(eq(petQuestDefinitions.id, id)).limit(1)
    if (row) return this.mapQuestRow(row)
    const fallback = this.fallbackBuiltinQuests().find((q) => q.id === id)
    return fallback ?? null
  }

  private async computeMetricsForWindow(
    userId: string,
    startIso: string | null,
    endIso: string | null,
  ): Promise<Record<PetQuestMetric, number>> {
    const cardsCond = sql`
      ${startIso ? sql`and updated_at >= ${startIso}::timestamptz` : sql``}
      ${endIso ? sql`and updated_at <= ${endIso}::timestamptz` : sql``}
    `
    const gamesCond = sql`
      ${startIso ? sql`and played_at >= ${startIso}::timestamptz` : sql``}
      ${endIso ? sql`and played_at <= ${endIso}::timestamptz` : sql``}
    `
    const attemptsCond = sql`
      ${startIso ? sql`and submitted_at >= ${startIso}::timestamptz` : sql``}
      ${endIso ? sql`and submitted_at <= ${endIso}::timestamptz` : sql``}
    `
    const vocabSubCond = sql`
      ${startIso ? sql`and completed_at >= ${startIso}::timestamptz` : sql``}
      ${endIso ? sql`and completed_at <= ${endIso}::timestamptz` : sql``}
    `

    const [cardsRes, gamesRes, attemptsRes, assignmentsRes, vocabAssignRes, correctRes, daysRes] = await Promise.all([
      this.db.execute(sql`
        select count(*)::int as n
        from card_reviews
        where user_id = ${userId} ${cardsCond}
      `) as unknown as Promise<Rows<{ n: number }>>,
      this.db.execute(sql`
        select count(*)::int as n
        from vocab_game_logs
        where user_id = ${userId} and score > 0 ${gamesCond}
      `) as unknown as Promise<Rows<{ n: number }>>,
      this.db.execute(sql`
        select count(*)::int as n
        from attempts
        where user_id = ${userId}
          and status in ('SUBMITTED', 'EXPIRED')
          and (coalesce(correct_count, 0) + coalesce(incorrect_count, 0)) > 0
          ${attemptsCond}
      `) as unknown as Promise<Rows<{ n: number }>>,
      this.db.execute(sql`
        select count(distinct assignment_id)::int as n
        from attempts
        where user_id = ${userId}
          and assignment_id is not null
          and status in ('SUBMITTED', 'EXPIRED')
          and (coalesce(correct_count, 0) + coalesce(incorrect_count, 0)) > 0
          ${attemptsCond}
      `) as unknown as Promise<Rows<{ n: number }>>,
      this.db.execute(sql`
        select count(distinct assignment_id)::int as n
        from assignment_vocab_submissions
        where user_id = ${userId} ${vocabSubCond}
      `) as unknown as Promise<Rows<{ n: number }>>,
      this.db.execute(sql`
        select coalesce(sum(correct_count), 0)::int as n
        from attempts
        where user_id = ${userId}
          and status in ('SUBMITTED', 'EXPIRED')
          and (coalesce(correct_count, 0) + coalesce(incorrect_count, 0)) > 0
          ${attemptsCond}
      `) as unknown as Promise<Rows<{ n: number }>>,
      this.db.execute(sql`
        select count(distinct day)::int as n from (
          select to_char(updated_at at time zone ${TZ_SQL}, 'YYYY-MM-DD') as day
          from card_reviews
          where user_id = ${userId} ${cardsCond}
          union
          select played_day as day
          from vocab_game_logs
          where user_id = ${userId} and score > 0 ${gamesCond}
          union
          select to_char(submitted_at at time zone ${TZ_SQL}, 'YYYY-MM-DD') as day
          from attempts
          where user_id = ${userId}
            and status in ('SUBMITTED', 'EXPIRED')
            and (coalesce(correct_count, 0) + coalesce(incorrect_count, 0)) > 0
            ${attemptsCond}
          union
          select to_char(completed_at at time zone ${TZ_SQL}, 'YYYY-MM-DD') as day
          from assignment_vocab_submissions
          where user_id = ${userId} ${vocabSubCond}
        ) active
      `) as unknown as Promise<Rows<{ n: number }>>,
    ])

    const gamesCount = Number(gamesRes.rows[0]?.n ?? 0)
    const attemptsCount = Number(attemptsRes.rows[0]?.n ?? 0)
    return {
      FLASHCARDS: Number(cardsRes.rows[0]?.n ?? 0),
      VOCAB_GAMES: gamesCount,
      STUDY_SESSIONS: gamesCount + attemptsCount,
      ASSIGNMENTS: Number(assignmentsRes.rows[0]?.n ?? 0) + Number(vocabAssignRes.rows[0]?.n ?? 0),
      CORRECT_ANSWERS: Number(correctRes.rows[0]?.n ?? 0),
      STUDY_DAYS: Number(daysRes.rows[0]?.n ?? 0),
      CHECK_IN: 1,
    }
  }
}

type QuestDefRow = {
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
  startsAt: Date | null
  endsAt: Date | null
  sortOrder: number
}
