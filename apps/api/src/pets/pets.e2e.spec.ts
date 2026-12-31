import type { INestApplication } from '@nestjs/common'
import { PET_SPECIES } from '@toeic/shared'
import { ADMIN, createTestApp, login, type TestClient } from '../test/test-app'

describe('Pet system (e2e on PGlite)', () => {
  let app: INestApplication
  let admin: TestClient
  let student: TestClient
  let studentId: string

  beforeAll(async () => {
    app = await createTestApp()
    const a = await login(app, ADMIN.username, ADMIN.password)
    await a.c.post('/auth/change-password').send({ currentPassword: ADMIN.password, newPassword: 'AdminPass123' })
    admin = a.c

    const created = await admin.post('/users/students').send({ fullName: 'Học Viên Pet', email: 'pet.student@test.local' })
    studentId = created.body.user.id as string
    const temp = created.body.temporaryPassword as string
    const s = await login(app, created.body.user.studentCode as string, temp)
    await s.c.post('/auth/change-password').send({ currentPassword: temp, newPassword: 'StudentPass99' })
    student = s.c
  })

  afterAll(async () => {
    await app.close()
  })

  it('supports grant, incubate via real study progress, hatch, feed, evolve, skin equip, quest claim, and shop limits', async () => {
    // 1. Admin grants starter egg, legendary food, evo stone, and exclusive skin
    expect(
      (await admin.post('/admin/pets/grant').send({ userId: studentId, kind: 'ITEM', itemId: 'egg-common', quantity: 1, reason: 'Quà mở màn' })).status,
    ).toBe(201)
    expect(
      (await admin.post('/admin/pets/grant').send({ userId: studentId, kind: 'ITEM', itemId: 'food-legendary', quantity: 5, reason: 'Thức ăn test' })).status,
    ).toBe(201)
    expect(
      (await admin.post('/admin/pets/grant').send({ userId: studentId, kind: 'ITEM', itemId: 'evo-stone', quantity: 2, reason: 'Đá tiến hóa test' })).status,
    ).toBe(201)
    expect(
      (await admin.post('/admin/pets/grant').send({ userId: studentId, kind: 'SKIN', skinId: 'skin-center-top1', expiresDays: null, reason: 'Skin vinh danh' })).status,
    ).toBe(201)

    const initial = await student.get('/pets/me')
    expect(initial.status).toBe(200)
    expect(initial.body.inventory['egg-common']).toBe(1)
    expect(initial.body.unlockedSkins.some((s: { skinId: string }) => s.skinId === 'skin-center-top1')).toBe(true)

    // 2. Start incubating in slot 0
    const started = await student.post('/pets/incubators/start').send({ eggId: 'egg-common', slotIndex: 0 })
    expect(started.status).toBe(201)
    expect(started.body.inventory['egg-common']).toBe(0)
    expect(started.body.incubators).toHaveLength(1)
    const incubatorId = started.body.incubators[0].id as string

    // Cannot hatch before studying
    const tooEarly = await student.post('/pets/incubators/hatch').send({ incubatorId })
    expect(tooEarly.status).toBe(400)

    // 3. Complete 2 vocab games with score > 0 (2 × 15 = 30 pts, meets egg-common requirement 30)
    for (let i = 0; i < 2; i++) {
      const g = await student.post('/study/games/complete').send({
        gameKind: 'QUIZ',
        deckLabel: 'Pet Incubator Test',
        score: 10,
        totalItems: 10,
      })
      expect(g.status).toBe(200)
    }

    const ready = await student.get('/pets/me')
    expect(ready.body.incubators[0].readyToHatch).toBe(true)

    // 4. Hatch egg -> gets first active Pet
    const hatched = await student.post('/pets/incubators/hatch').send({ incubatorId })
    expect(hatched.status).toBe(201)
    expect(hatched.body.outcome).toBe('NEW')
    expect(hatched.body.pet.isActive).toBe(true)
    const petId = hatched.body.pet.id as string

    // 5. Feed 5× food-legendary (2000 XP) -> level >= 10, then evolve to stage 2
    const fed = await student.post('/pets/feed').send({ petId, foodId: 'food-legendary', quantity: 5 })
    expect(fed.status).toBe(201)
    expect(fed.body.activePet.level).toBeGreaterThanOrEqual(10)

    const evolved = await student.post('/pets/evolve').send({ petId })
    expect(evolved.status).toBe(201)
    expect(evolved.body.activePet.stage).toBe(2)
    expect(evolved.body.inventory['evo-stone']).toBe(1)

    // 6. Equip exclusive skin & rename
    const skinned = await student.patch('/pets/skin').send({ petId, skinId: 'skin-center-top1' })
    expect(skinned.status).toBe(200)
    expect(skinned.body.activePet.equippedSkinId).toBe('skin-center-top1')

    const renamed = await student.patch('/pets/active').send({ petId, nickname: 'Bé Cưng TOEIC' })
    expect(renamed.status).toBe(200)
    expect(renamed.body.activePet.nickname).toBe('Bé Cưng TOEIC')

    // 7. Claim daily-study quest (completed via vocab games) & verify idempotency
    const claimed = await student.post('/pets/quests/claim').send({ questId: 'daily-study' })
    expect(claimed.status).toBe(201)
    expect(claimed.body.inventory['egg-common']).toBe(1)
    expect(claimed.body.inventory['food-rare']).toBe(1)
    const claimedAgain = await student.post('/pets/quests/claim').send({ questId: 'daily-study' })
    expect(claimedAgain.status).toBe(409)

    // 8. Shop purchase deducts rewardPoints, logs PET_SHOP in ledger, and enforces weekly limit
    expect(
      (await admin.post('/reports/honor/points').send({ userId: studentId, delta: 2000, reason: 'Thưởng test shop' })).status,
    ).toBe(201)

    const bought = await student.post('/pets/shop/buy').send({ itemId: 'egg-legendary', quantity: 1 })
    expect(bought.status).toBe(201)
    expect(bought.body.rewardPoints).toBe(1100)
    expect(bought.body.inventory['egg-legendary']).toBe(1)

    // Second legendary egg in same week exceeds weeklyLimit (1)
    const overLimit = await student.post('/pets/shop/buy').send({ itemId: 'egg-legendary', quantity: 1 })
    expect(overLimit.status).toBe(400)

    const rewards = await student.get('/me/rewards')
    expect(rewards.status).toBe(200)
    expect(rewards.body.ledger.some((e: { source: string; delta: number }) => e.source === 'PET_SHOP' && e.delta === -900)).toBe(true)
  })

  it('allows assigned teacher to award reward points and incubator study points, but blocks out-of-class or forbidden grants', async () => {
    const cls = await admin.post('/classes').send({ name: 'Lớp Pet Teacher Test' })
    expect(cls.status).toBe(201)
    const classId = cls.body.id as string

    const tCreated = await admin.post('/users/staff').send({ username: 'teacher.pet', fullName: 'Thầy Pet', role: 'TEACHER' })
    expect(tCreated.status).toBe(201)
    const teacherId = tCreated.body.user.id as string
    const tTemp = tCreated.body.temporaryPassword as string
    const tLogin = await login(app, 'teacher.pet', tTemp)
    await tLogin.c.post('/auth/change-password').send({ currentPassword: tTemp, newPassword: 'TeacherPass99' })
    const teacher = tLogin.c

    // Assign teacher to class, and assign studentId to class
    const assignTeacher = await admin.agent
      .put(`/api/v1/classes/${classId}/teachers`)
      .set('x-toeic-client', 'web')
      .send({ teacherIds: [teacherId] })
    expect(assignTeacher.status).toBe(200)
    const assignStudent = await admin.agent
      .put('/api/v1/classes/members')
      .set('x-toeic-client', 'web')
      .send({ userId: studentId, classId })
    expect(assignStudent.status).toBe(200)

    // Create a second student NOT in teacher's class
    const otherRes = await admin.post('/users/students').send({ fullName: 'Học Viên Lớp Khác', email: 'other.pet@test.local' })
    const otherId = otherRes.body.user.id as string

    // Teacher awards positive reward points to in-class student -> 201
    const okPts = await teacher.post('/reports/honor/points').send({ userId: studentId, delta: 120, reason: 'Thưởng chăm chỉ trên lớp' })
    expect(okPts.status).toBe(201)

    // Teacher cannot deduct points -> 403
    const negPts = await teacher.post('/reports/honor/points').send({ userId: studentId, delta: -20, reason: 'Thử trừ điểm' })
    expect(negPts.status).toBe(403)

    // Teacher cannot award points to out-of-class student -> 403
    const outPts = await teacher.post('/reports/honor/points').send({ userId: otherId, delta: 50, reason: 'Ngoài lớp' })
    expect(outPts.status).toBe(403)

    // Student puts an egg-common into slot 0, then teacher awards 30 STUDY_POINTS -> egg becomes readyToHatch!
    const inc = await student.post('/pets/incubators/start').send({ eggId: 'egg-common', slotIndex: 0 })
    expect(inc.status).toBe(201)
    const okStudy = await teacher
      .post('/admin/pets/grant')
      .send({ userId: studentId, kind: 'STUDY_POINTS', studyPoints: 30, reason: 'Hoàn thành bài tập giấy' })
    expect(okStudy.status).toBe(201)
    const state = await student.get('/pets/me')
    expect(state.body.incubators[0].readyToHatch).toBe(true)

    // Teacher cannot grant ITEM/SKIN or grant to out-of-class student -> 403
    expect(
      (await teacher.post('/admin/pets/grant').send({ userId: studentId, kind: 'ITEM', itemId: 'egg-legendary', quantity: 1, reason: 'Test' })).status,
    ).toBe(403)
    expect(
      (await teacher.post('/admin/pets/grant').send({ userId: otherId, kind: 'STUDY_POINTS', studyPoints: 20, reason: 'Test' })).status,
    ).toBe(403)

    // Teacher cannot access /pets/me
    expect((await teacher.get('/pets/me')).status).toBe(403)
  })

  it('auto-unlocks all pets and exclusive skins for ADMIN on /pets/me', async () => {
    const res = await admin.get('/pets/me')
    expect(res.status).toBe(200)
    expect(res.body.pets).toHaveLength(PET_SPECIES.length)
    expect(res.body.unlockedSkins).toHaveLength(7)
    expect(res.body.activePet).toBeTruthy()

    const otherPet = res.body.pets.find((p: { isActive: boolean }) => !p.isActive)
    expect(otherPet).toBeTruthy()
    expect((await admin.patch('/pets/active').send({ petId: otherPet.id })).status).toBe(200)
    expect((await admin.patch('/pets/skin').send({ petId: otherPet.id, skinId: 'skin-seasonal-champion' })).status).toBe(200)

    // Switch Stage 3 pet to display Stage 1 and Stage 2
    const stage1 = await admin.patch('/pets/stage').send({ petId: otherPet.id, displayStage: 1 })
    expect(stage1.status).toBe(200)
    expect(stage1.body.activePet.stage).toBe(3)
    expect(stage1.body.activePet.displayStage).toBe(1)

    const stage2 = await admin.patch('/pets/stage').send({ petId: otherPet.id, displayStage: 2 })
    expect(stage2.status).toBe(200)
    expect(stage2.body.activePet.displayStage).toBe(2)

    // Unknown petId -> 404
    expect((await admin.patch('/pets/stage').send({ petId: '00000000-0000-0000-0000-000000000000', displayStage: 1 })).status).toBe(404)

    // Student's Stage 2 pet cannot select Stage 3 -> 400
    const sMe = await student.get('/pets/me')
    const sPetId = sMe.body.activePet.id as string
    expect((await student.patch('/pets/stage').send({ petId: sPetId, displayStage: 3 })).status).toBe(400)
    // Student's Stage 2 pet can select Stage 1 -> 200
    const sStage1 = await student.patch('/pets/stage').send({ petId: sPetId, displayStage: 1 })
    expect(sStage1.status).toBe(200)
    expect(sStage1.body.activePet.displayStage).toBe(1)
  })

  it('supports admin CRUD for custom pet quests (Daily/Weekly/Event/Check-in), built-in guards, direct Pet EXP, and no-pet conversion', async () => {
    // Teacher cannot access /admin/pets/quests
    const tUser = await admin.post('/users/staff').send({ fullName: 'GV Quest', username: `gv.quest.${Date.now()}`, role: 'TEACHER' })
    expect(tUser.status).toBe(201)
    const tTemp = tUser.body.temporaryPassword as string
    const tLogin = await login(app, tUser.body.user.username as string, tTemp)
    await tLogin.c.post('/auth/change-password').send({ currentPassword: tTemp, newPassword: 'TeacherPass99' })
    expect((await tLogin.c.get('/admin/pets/quests')).status).toBe(403)

    // Lists 5 built-in quests
    const listRes = await admin.get('/admin/pets/quests')
    expect(listRes.status).toBe(200)
    expect((listRes.body as Array<{ id: string }>).length).toBeGreaterThanOrEqual(5)
    expect((listRes.body as Array<{ id: string }>).some((q) => q.id === 'daily-cards')).toBe(true)

    // Cannot delete built-in quest
    expect((await admin.delete('/admin/pets/quests/daily-cards')).status).toBe(400)

    // Can disable & re-enable built-in quest
    const builtIn = (listRes.body as Array<Record<string, unknown>>).find((q) => q.id === 'daily-cards')!
    const offRes = await admin.patch('/admin/pets/quests/daily-cards').send({
      title: builtIn.title,
      description: builtIn.description,
      cycle: builtIn.cycle,
      metric: builtIn.metric,
      target: builtIn.target,
      unitLabel: builtIn.unitLabel,
      enabled: false,
      rewards: builtIn.rewards,
      rewardPetXp: builtIn.rewardPetXp,
      rewardPoints: builtIn.rewardPoints,
      sortOrder: builtIn.sortOrder,
    })
    expect(offRes.status).toBe(200)
    const hiddenMe = await student.get('/pets/me')
    expect((hiddenMe.body.quests as Array<{ id: string }>).some((q) => q.id === 'daily-cards')).toBe(false)

    // Re-enable built-in quest
    const onRes = await admin.patch('/admin/pets/quests/daily-cards').send({
      title: builtIn.title,
      description: builtIn.description,
      cycle: builtIn.cycle,
      metric: builtIn.metric,
      target: builtIn.target,
      unitLabel: builtIn.unitLabel,
      enabled: true,
      rewards: builtIn.rewards,
      rewardPetXp: builtIn.rewardPetXp,
      rewardPoints: builtIn.rewardPoints,
      sortOrder: builtIn.sortOrder,
    })
    expect(onRes.status).toBe(200)

    // Create custom EVENT CHECK_IN quest with direct Pet EXP + Reward Points + food item
    const created = await admin.post('/admin/pets/quests').send({
      title: 'Điểm danh Năm Mới 2027',
      description: 'Nhận quà sự kiện đầu năm',
      cycle: 'EVENT',
      metric: 'CHECK_IN',
      target: 1,
      unitLabel: 'lượt',
      enabled: true,
      rewards: [{ itemId: 'food-epic', quantity: 1 }],
      rewardPetXp: 60,
      rewardPoints: 30,
      startsAt: new Date(Date.now() - 3600_000).toISOString(),
      endsAt: new Date(Date.now() + 86_400_000).toISOString(),
    })
    expect(created.status).toBe(201)
    const questId = created.body.id as string

    // Student with active pet claims -> gets direct EXP + 30 points + 1 food-epic
    const beforeStudent = await student.get('/pets/me')
    const qView = (beforeStudent.body.quests as Array<{ id: string; claimable: boolean }>).find((q) => q.id === questId)
    expect(qView?.claimable).toBe(true)
    const beforePts = Number(beforeStudent.body.rewardPoints)
    const beforeEpic = Number(beforeStudent.body.inventory['food-epic'] ?? 0)
    const beforeLevel = Number(beforeStudent.body.activePet.level)
    const beforeXp = Number(beforeStudent.body.activePet.xp)

    const claimed = await student.post('/pets/quests/claim').send({ questId })
    expect(claimed.status).toBe(201)
    expect(Number(claimed.body.rewardPoints)).toBe(beforePts + 30)
    expect(Number(claimed.body.inventory['food-epic'])).toBe(beforeEpic + 1)
    const xpIncreased =
      Number(claimed.body.activePet.level) > beforeLevel ||
      Number(claimed.body.activePet.xp) > beforeXp
    expect(xpIncreased).toBe(true)

    // Duplicate claim -> 409
    expect((await student.post('/pets/quests/claim').send({ questId })).status).toBe(409)

    // Brand-new student with NO pet claims -> rewardPetXp (60) converts to ceil(60/25) = 3 food-common
    const noPetRes = await admin.post('/users/students').send({ fullName: 'HV Chưa Có Pet' })
    const noPetTemp = noPetRes.body.temporaryPassword as string
    const npLogin = await login(app, noPetRes.body.user.studentCode as string, noPetTemp)
    await npLogin.c.post('/auth/change-password').send({ currentPassword: noPetTemp, newPassword: 'StudentPass99' })
    const npClaim = await npLogin.c.post('/pets/quests/claim').send({ questId })
    expect(npClaim.status).toBe(201)
    expect(Number(npClaim.body.inventory['food-common'])).toBe(3)
    expect(Number(npClaim.body.inventory['food-epic'])).toBe(1)
    expect(Number(npClaim.body.rewardPoints)).toBe(30)

    // Delete custom quest -> 204
    expect((await admin.delete(`/admin/pets/quests/${questId}`)).status).toBe(204)
  })

  it('serves pet leaderboards excluding ADMIN, handles both modes/scopes, and settles Top 3 Pet rewards idempotently', async () => {
    // Student leaderboard works and excludes ADMIN (who auto-owns all 22 Lv.30 pets)
    const studentBoard = await student.get('/me/honor/pets')
    expect(studentBoard.status).toBe(200)
    const centerStrongest = studentBoard.body.boards.center.strongest.entries as Array<{ userId: string; score: number }>
    expect(centerStrongest.length).toBeGreaterThanOrEqual(1)
    expect(centerStrongest.every((e) => e.userId === studentId || e.score > 0)).toBe(true)
    expect(studentBoard.body.boards.center.strongest.you?.userId).toBe(studentId)
    expect(studentBoard.body.boards.center.collector.you?.speciesCount).toBeGreaterThanOrEqual(1)

    // Ensure ADMIN user is NOT listed in staff pet leaderboard
    const staffBoard = await admin.get('/reports/honor/pets')
    expect(staffBoard.status).toBe(200)
    const adminMe = await admin.get('/auth/me')
    const adminId = adminMe.body.user.id as string
    expect((staffBoard.body.center.collector.entries as Array<{ userId: string }>).some((e) => e.userId === adminId)).toBe(false)

    // Teacher sees only their own class on /reports/honor/pets and cannot settle
    const tUser = await admin.post('/users/staff').send({ fullName: 'GV Pet Honor', username: `gv.ph.${Date.now()}`, role: 'TEACHER' })
    const tLogin = await login(app, tUser.body.user.username as string, tUser.body.temporaryPassword as string)
    await tLogin.c.post('/auth/change-password').send({ currentPassword: tUser.body.temporaryPassword, newPassword: 'TeacherPass99' })
    const teacherPetBoard = await tLogin.c.get('/reports/honor/pets')
    expect(teacherPetBoard.status).toBe(200)
    expect(teacherPetBoard.body.classes).toHaveLength(0)
    expect((await tLogin.c.post('/reports/honor/pets/settle').send({ scope: 'center', mode: 'strongest', period: 'week' })).status).toBe(403)

    // Admin settles center strongest week -> awards points + item, duplicate returns 409
    const beforePts = Number((await student.get('/pets/me')).body.rewardPoints)
    const settled = await admin.post('/reports/honor/pets/settle').send({ scope: 'center', mode: 'strongest', period: 'week' })
    expect(settled.status).toBe(201)
    expect(settled.body.winners.length).toBeGreaterThanOrEqual(1)
    const winner = settled.body.winners.find((w: { userId: string }) => w.userId === studentId)
    expect(winner).toBeTruthy()
    expect(Number((await student.get('/pets/me')).body.rewardPoints)).toBe(beforePts + Number(winner.points))

    const dup = await admin.post('/reports/honor/pets/settle').send({ scope: 'center', mode: 'strongest', period: 'week' })
    expect(dup.status).toBe(409)

    // Study settlement list does not get polluted by PET_ settlements
    const studyHonor = await admin.get('/reports/honor')
    expect((studyHonor.body.settlements as Array<{ cycleKey: string }>).every((s) => !s.cycleKey.startsWith('PET_'))).toBe(true)
  })
})
