import { Inject, Injectable } from '@nestjs/common'
import {
  type AssignmentDetailDto,
  type AssignmentDto,
  type AssignmentKind,
  type AssignmentProgressDto,
  type CompleteVocabGameAssignmentInput,
  type CompleteVocabGameAssignmentResultDto,
  type CreateAssignmentInput,
  type CreateFillAssignmentInput,
  type CreateVocabGameAssignmentInput,
  type ExamPartDto,
  FILL_EXAM_SOURCE,
  FILL_PART_CODE,
  FILL_QUESTION_TYPE,
  FOCUS_MIN_AWAY_SECONDS,
  getPetItemLabel,
  type PetFoodId,
  type Skill,
  splitFillAlternatives,
  type StudentAssignmentStatus,
  UNASSIGNED_VOCAB_SET,
  type UpdateAssignmentInput,
} from '@toeic/shared'
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { AuditService } from '../audit/audit.service'
import { AppException } from '../common/app-exception'
import type { AuthUser } from '../common/decorators'
import { DB, type Db } from '../db/database.module'
import {
  assignmentImages,
  assignmentStudents,
  assignmentVocabSubmissions,
  assignments,
  classes,
  classMembers,
  classTeachers,
  attemptAnswers,
  attemptFocusLeaves,
  attempts,
  examParts,
  exams,
  parts,
  questionGroups,
  questionOptions,
  questions,
  rewardPointLedger,
  skills,
  users,
  vocabEntries,
  vocabSets,
  vocabUnits,
  type AssignmentRow,
} from '../db/schema'
import { AttemptsService } from '../exams/attempts.service'
import { planAudioTracks, type AudioPartInfo } from '../exams/exam-audio'
import { PetsService } from '../pets/pets.service'
import { AssetStoreService } from '../storage/asset-store.service'
import { StudyService } from '../study/study.service'
import { buildAssignmentReport, type ReportQuestion, type ReportStudent } from './result-sheet'

type Actor = Pick<AuthUser, 'id' | 'role'> & { ip?: string }

@Injectable()
export class AssignmentsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly assetStore: AssetStoreService,
    private readonly attemptsService: AttemptsService,
    private readonly petsService: PetsService,
    private readonly studyService: StudyService,
  ) {}

  async create(actor: Actor, input: CreateAssignmentInput): Promise<AssignmentDto> {
    const exam = await this.requirePublishedExam(input.examId)
    const examPartRows = await this.examPartsOf(exam.id)
    const allowed = new Set(examPartRows.map((p) => p.code))
    const bad = input.partCodes.filter((c) => !allowed.has(c))
    if (bad.length) throw AppException.badRequest(`Đề không có part: ${bad.join(', ')}`)
    const partCodes = examPartRows.map((p) => p.code).filter((c) => input.partCodes.includes(c))

    const studentIds = await this.resolveStudents(actor, { studentIds: input.studentIds, classIds: input.classIds })
    if (studentIds.length === 0) {
      throw AppException.badRequest(input.classIds?.length ? 'Lớp đã chọn chưa có học viên đang hoạt động' : 'Chưa có học viên nào để giao bài')
    }

    const dueAt = input.dueAt ? new Date(input.dueAt) : null
    if (dueAt && Number.isNaN(dueAt.getTime())) throw AppException.badRequest('Ngày hạn không hợp lệ')

    const publish = input.publish !== false
    const id = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(assignments)
        .values({
          title: input.title,
          description: input.description,
          createdBy: actor.id,
          examId: exam.id,
          partCodes,
          durationSeconds: input.durationSeconds,
          dueAt,
          status: publish ? 'PUBLISHED' : 'DRAFT',
          publishedAt: publish ? new Date() : null,
        })
        .returning({ id: assignments.id })
      await tx.insert(assignmentStudents).values(studentIds.map((userId) => ({ assignmentId: row.id, userId })))
      return row.id
    })
    await this.audit.log({
      action: publish ? 'ASSIGNMENT_PUBLISHED' : 'ASSIGNMENT_CREATED',
      actorId: actor.id,
      entityType: 'assignment',
      entityId: id,
      metadata: { examId: exam.id, partCodes, studentCount: studentIds.length, ...(input.classIds?.length ? { classIds: input.classIds } : {}) },
      ip: actor.ip,
    })
    const [dto] = await this.toDtos([await this.requireRow(id)])
    return dto
  }

  /** Cloze homework. The paper stays out of the exam bank until `saveToBank`. */
  async createFill(actor: Actor, input: CreateFillAssignmentInput): Promise<AssignmentDto> {
    const blanks = input.items.flatMap((item) => item.answers.map((raw) => ({ prompt: item.prompt, accepted: splitFillAlternatives(raw) })))
    if (blanks.some((blank) => blank.accepted.length === 0)) throw AppException.badRequest('Mỗi chỗ trống cần ít nhất một đáp án')
    if (blanks.length > 80) throw AppException.badRequest('Một bài điền từ tối đa 80 chỗ trống')

    const [part] = await this.db.select().from(parts).where(eq(parts.code, FILL_PART_CODE)).limit(1)
    if (!part) throw AppException.badRequest('Chưa có dạng bài điền từ')

    const studentIds = await this.resolveStudents(actor, { studentIds: input.studentIds, classIds: input.classIds })
    if (studentIds.length === 0) {
      throw AppException.badRequest(input.classIds?.length ? 'Lớp đã chọn chưa có học viên đang hoạt động' : 'Chưa có học viên nào để giao bài')
    }
    const dueAt = input.dueAt ? new Date(input.dueAt) : null
    if (dueAt && Number.isNaN(dueAt.getTime())) throw AppException.badRequest('Ngày hạn không hợp lệ')
    const publish = input.publish !== false

    const id = await this.db.transaction(async (tx) => {
      const [exam] = await tx
        .insert(exams)
        .values({
          code: `FILL-${Date.now().toString(36).toUpperCase()}`,
          title: input.title,
          description: input.description,
          source: FILL_EXAM_SOURCE,
          status: 'DRAFT',
          difficulty: 'MEDIUM',
          durationSeconds: input.durationSeconds,
          totalQuestions: blanks.length,
          createdBy: actor.id,
        })
        .returning({ id: exams.id })
      const [examPart] = await tx
        .insert(examParts)
        .values({ examId: exam.id, partId: part.id, displayOrder: 1, questionStart: 1, questionEnd: blanks.length })
        .returning({ id: examParts.id })

      let number = 1
      for (const [itemIndex, item] of input.items.entries()) {
        const [group] = await tx
          .insert(questionGroups)
          .values({ examPartId: examPart.id, groupKey: `item-${itemIndex + 1}`, displayOrder: itemIndex + 1 })
          .returning({ id: questionGroups.id })
        for (const raw of item.answers) {
          await tx.insert(questions).values({
            examPartId: examPart.id,
            groupId: group.id,
            questionNumber: number,
            type: FILL_QUESTION_TYPE,
            prompt: item.prompt,
            explanation: item.explanation?.trim() || null,
            explanationStatus: item.explanation?.trim() ? 'READY' : 'NONE',
            acceptedAnswers: splitFillAlternatives(raw),
          })
          number += 1
        }
      }

      const [row] = await tx
        .insert(assignments)
        .values({
          title: input.title,
          description: input.description,
          createdBy: actor.id,
          examId: exam.id,
          partCodes: [FILL_PART_CODE],
          durationSeconds: input.durationSeconds,
          dueAt,
          status: publish ? 'PUBLISHED' : 'DRAFT',
          publishedAt: publish ? new Date() : null,
        })
        .returning({ id: assignments.id })
      await tx.insert(assignmentStudents).values(studentIds.map((userId) => ({ assignmentId: row.id, userId })))
      return row.id
    })

    await this.audit.log({
      action: publish ? 'ASSIGNMENT_PUBLISHED' : 'ASSIGNMENT_CREATED',
      actorId: actor.id,
      entityType: 'assignment',
      entityId: id,
      metadata: { fillBlank: true, blanks: blanks.length, studentCount: studentIds.length, ...(input.classIds?.length ? { classIds: input.classIds } : {}) },
      ip: actor.ip,
    })
    const row = await this.requireRow(id)
    if (row.examId) {
      await this.assetStore.archiveExamSource(row.examId, { title: input.title, description: input.description, durationSeconds: input.durationSeconds, items: input.items }, actor.id)
    }
    return (await this.toDtos([row]))[0]
  }

  /** Assign a vocab game (MATCH, QUIZ, SPELL, MIX) on a vocab set unit with optional one-time reward. */
  async createVocabGame(actor: Actor, input: CreateVocabGameAssignmentInput): Promise<AssignmentDto> {
    if (input.vocabSetId === UNASSIGNED_VOCAB_SET) {
      throw AppException.badRequest('Không thể giao bộ từ chưa phân loại.')
    }
    const [vset] = await this.db
      .select({ id: vocabSets.id, title: vocabSets.title })
      .from(vocabSets)
      .where(eq(vocabSets.id, input.vocabSetId))
      .limit(1)
    if (!vset) throw AppException.notFound('Không tìm thấy bộ từ vựng.')

    const [vunit] = await this.db
      .select({ id: vocabUnits.id })
      .from(vocabUnits)
      .where(and(eq(vocabUnits.setId, input.vocabSetId), eq(vocabUnits.position, input.unitIndex)))
      .limit(1)
    if (!vunit) throw AppException.notFound(`Không tìm thấy Unit ${input.unitIndex} trong bộ từ này.`)

    const [{ n: validWordCount }] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(vocabEntries)
      .where(
        and(
          eq(vocabEntries.unitId, vunit.id),
          sql`coalesce(trim(${vocabEntries.meaning}), '') <> ''`,
          sql`coalesce(trim(${vocabEntries.partOfSpeech}), '') <> ''`,
        ),
      )

    const minWords = input.gameKind === 'SPELL' ? 1 : 4
    if (validWordCount < minWords) {
      throw AppException.badRequest(
        `Unit ${input.unitIndex} chỉ có ${validWordCount} từ hợp lệ (cần tối thiểu ${minWords} từ cho chế độ ${input.gameKind}).`,
      )
    }

    const studentIds = await this.resolveStudents(actor, { studentIds: input.studentIds, classIds: input.classIds })
    if (studentIds.length === 0) {
      throw AppException.badRequest(input.classIds?.length ? 'Lớp đã chọn chưa có học viên đang hoạt động' : 'Chưa có học viên nào để giao bài')
    }

    const dueAt = input.dueAt ? new Date(input.dueAt) : null
    if (dueAt && Number.isNaN(dueAt.getTime())) throw AppException.badRequest('Ngày hạn không hợp lệ')

    const publish = input.publish !== false
    const rewardConfig =
      input.rewardPoints > 0 || (input.foodId && input.foodQty)
        ? {
            rewardPoints: input.rewardPoints,
            foodId: input.foodId ?? null,
            foodQty: input.foodId ? (input.foodQty ?? 0) : 0,
          }
        : null

    const vocabGameConfig = {
      vocabSetId: vset.id,
      vocabSetTitle: vset.title,
      unitIndex: input.unitIndex,
      gameKind: input.gameKind,
      wordCount: validWordCount,
    }

    const id = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(assignments)
        .values({
          title: input.title,
          description: input.description,
          createdBy: actor.id,
          assignmentKind: 'VOCAB_GAME',
          examId: null,
          partCodes: [],
          durationSeconds: 0,
          vocabGameConfig,
          rewardConfig,
          dueAt,
          status: publish ? 'PUBLISHED' : 'DRAFT',
          publishedAt: publish ? new Date() : null,
        })
        .returning({ id: assignments.id })
      await tx.insert(assignmentStudents).values(studentIds.map((userId) => ({ assignmentId: row.id, userId })))
      return row.id
    })

    await this.audit.log({
      action: publish ? 'ASSIGNMENT_PUBLISHED' : 'ASSIGNMENT_CREATED',
      actorId: actor.id,
      entityType: 'assignment',
      entityId: id,
      metadata: {
        kind: 'VOCAB_GAME',
        vocabGameConfig,
        rewardConfig,
        studentCount: studentIds.length,
        ...(input.classIds?.length ? { classIds: input.classIds } : {}),
      },
      ip: actor.ip,
    })

    return (await this.toDtos([await this.requireRow(id)]))[0]
  }

  /** Student finishes a vocab game assignment. Grants configured rewards once on first completion. */
  async completeVocabGame(
    userId: string,
    assignmentId: string,
    input: CompleteVocabGameAssignmentInput,
    now = new Date(),
  ): Promise<CompleteVocabGameAssignmentResultDto> {
    const row = await this.requireRow(assignmentId)
    if (row.assignmentKind !== 'VOCAB_GAME' || !row.vocabGameConfig) {
      throw AppException.badRequest('Bài tập này không phải dạng trò chơi từ vựng.')
    }
    if (row.status === 'DRAFT') throw AppException.notFound('Không tìm thấy bài tập')
    if (row.status === 'CLOSED') throw AppException.forbidden('Bài tập đã đóng')

    const [assigned] = await this.db
      .select({ userId: assignmentStudents.userId })
      .from(assignmentStudents)
      .where(and(eq(assignmentStudents.assignmentId, assignmentId), eq(assignmentStudents.userId, userId)))
      .limit(1)
    if (!assigned) throw AppException.forbidden('Bạn không được giao bài tập này.')

    const [existing] = await this.db
      .select({ id: assignmentVocabSubmissions.id })
      .from(assignmentVocabSubmissions)
      .where(and(eq(assignmentVocabSubmissions.assignmentId, assignmentId), eq(assignmentVocabSubmissions.userId, userId)))
      .limit(1)

    if (!existing && row.dueAt && row.dueAt.getTime() < now.getTime()) {
      throw AppException.forbidden('Đã hết hạn nộp bài')
    }

    const cfg = row.vocabGameConfig
    const rewardCfg = row.rewardConfig
    let firstCompletion = false
    let rewardPointsAwarded = 0
    let rewardFoodId: PetFoodId | null = null
    let rewardFoodQty = 0

    await this.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(assignmentVocabSubmissions)
        .values({
          assignmentId,
          userId,
          gameKind: cfg.gameKind,
          score: input.score,
          totalItems: input.totalItems,
          rewardGranted: false,
          rewardPointsAwarded: 0,
          rewardFoodId: null,
          rewardFoodQty: 0,
          completedAt: now,
        })
        .onConflictDoNothing({ target: [assignmentVocabSubmissions.assignmentId, assignmentVocabSubmissions.userId] })
        .returning({ id: assignmentVocabSubmissions.id })

      if (inserted) {
        firstCompletion = true
        const pts = Math.max(0, rewardCfg?.rewardPoints ?? 0)
        const foodId = rewardCfg?.foodId ?? null
        const foodQty = foodId ? Math.max(0, rewardCfg?.foodQty ?? 0) : 0

        if (pts > 0) {
          await tx
            .update(users)
            .set({ rewardPoints: sql`${users.rewardPoints} + ${pts}`, updatedAt: now })
            .where(eq(users.id, userId))
          await tx.insert(rewardPointLedger).values({
            userId,
            delta: pts,
            reason: `Hoàn thành bài tập game "${row.title}"`,
            source: 'VOCAB_GAME_ASSIGNMENT',
            createdAt: now,
          })
          rewardPointsAwarded = pts
        }
        if (foodId && foodQty > 0) {
          await this.petsService.grantInventoryTx(tx, userId, foodId, foodQty, now)
          rewardFoodId = foodId
          rewardFoodQty = foodQty
        }

        const hasReward = rewardPointsAwarded > 0 || (rewardFoodId !== null && rewardFoodQty > 0)
        await tx
          .update(assignmentVocabSubmissions)
          .set({
            rewardGranted: hasReward,
            rewardPointsAwarded,
            rewardFoodId,
            rewardFoodQty,
          })
          .where(eq(assignmentVocabSubmissions.id, inserted.id))
      } else {
        // Preserve original completed_at so replay never shifts quest/streak windows or on-time status.
        await tx
          .update(assignmentVocabSubmissions)
          .set({
            score: sql`greatest(${assignmentVocabSubmissions.score}, ${input.score})`,
            totalItems: input.totalItems,
          })
          .where(and(eq(assignmentVocabSubmissions.assignmentId, assignmentId), eq(assignmentVocabSubmissions.userId, userId)))
      }
    })

    // Record SRS reviews & daily-capped vocab_game_logs XP (never bypasses VOCAB_GAME_DAILY_XP_CAP).
    const gameRes = await this.studyService.completeGame(
      userId,
      {
        gameKind: cfg.gameKind,
        deckLabel: `${cfg.vocabSetTitle} · Unit ${cfg.unitIndex}`.slice(0, 160),
        score: input.score,
        totalItems: input.totalItems,
        reviewedCards: input.reviewedCards,
      },
      now,
    )

    if (firstCompletion) {
      await this.audit.log({
        action: 'ASSIGNMENT_VOCAB_GAME_COMPLETED',
        actorId: userId,
        entityType: 'assignment',
        entityId: assignmentId,
        metadata: {
          score: input.score,
          totalItems: input.totalItems,
          rewardPointsAwarded,
          rewardFoodId,
          rewardFoodQty,
          rewardFoodLabel: rewardFoodId ? getPetItemLabel(rewardFoodId) : null,
        },
      })
    }

    return {
      score: input.score,
      totalItems: input.totalItems,
      firstCompletion,
      rewardPointsAwarded,
      rewardFoodId,
      rewardFoodQty,
      xpAwarded: gameRes.xpAwarded,
      todayGameXp: gameRes.todayGameXp,
      dailyCap: gameRes.dailyCap,
    }
  }

  /** Publish the cloze paper into the exam bank so it can be practiced and assigned again. */
  async saveToBank(actor: Actor, id: string): Promise<AssignmentDto> {
    const row = await this.requireRow(id)
    if (row.assignmentKind === 'VOCAB_GAME' || !row.examId) {
      throw AppException.badRequest('Chỉ lưu bài điền từ vào bộ đề')
    }
    const [exam] = await this.db.select().from(exams).where(eq(exams.id, row.examId)).limit(1)
    if (!exam || exam.source !== FILL_EXAM_SOURCE) throw AppException.badRequest('Chỉ lưu bài điền từ vào bộ đề')
    if (exam.status === 'ARCHIVED') throw AppException.conflict('Đề đã được lưu trữ')
    if (exam.status !== 'PUBLISHED') {
      await this.db.update(exams).set({ status: 'PUBLISHED', publishedAt: new Date(), updatedAt: new Date() }).where(eq(exams.id, exam.id))
      await this.audit.log({ action: 'EXAM_PUBLISHED', actorId: actor.id, entityType: 'exam', entityId: exam.id, metadata: { assignmentId: id, fillBlank: true }, ip: actor.ip })
    }
    return (await this.toDtos([row]))[0]
  }

  async list(actor: Actor): Promise<AssignmentDto[]> {
    if (actor.role === 'STUDENT') {
      const rows = await this.db
        .select({ a: assignments })
        .from(assignmentStudents)
        .innerJoin(assignments, eq(assignments.id, assignmentStudents.assignmentId))
        .where(and(eq(assignmentStudents.userId, actor.id), inArray(assignments.status, ['PUBLISHED', 'CLOSED'])))
        .orderBy(desc(assignments.dueAt), desc(assignments.createdAt))
      return this.toDtos(
        rows.map((r) => r.a),
        actor.id,
      )
    }
    const rows = await this.db.select().from(assignments).orderBy(desc(assignments.createdAt))
    return this.toDtos(rows)
  }

  async get(actor: Actor, id: string): Promise<AssignmentDetailDto> {
    const row = await this.requireRow(id)
    if (actor.role === 'STUDENT') {
      const [mine] = await this.db
        .select({ userId: assignmentStudents.userId })
        .from(assignmentStudents)
        .where(and(eq(assignmentStudents.assignmentId, id), eq(assignmentStudents.userId, actor.id)))
        .limit(1)
      if (!mine || row.status === 'DRAFT') throw AppException.notFound('Không tìm thấy bài tập')
      const [dto] = await this.toDtos([row], actor.id)
      return { ...dto, students: [] }
    }
    const [dto] = await this.toDtos([row])
    return { ...dto, students: await this.progressFor(id, dto.parts) }
  }

  /** Excel in the center's class-result format. Only a full paper, and only after every assigned student has finished. */
  async report(actor: Actor, id: string): Promise<{ body: Buffer; filename: string }> {
    if (actor.role === 'STUDENT') throw AppException.forbidden('Học viên không xuất báo cáo lớp')
    const row = await this.requireRow(id)
    if (row.assignmentKind === 'VOCAB_GAME' || !row.examId) {
      throw AppException.conflict('Báo cáo Excel chỉ có cho bài tập giao cả bộ đề.')
    }
    const [dto] = await this.toDtos([row])
    if (!dto.wholeExam) throw AppException.conflict('Báo cáo Excel chỉ có khi bài tập giao cả bộ đề.')
    const roster = await this.progressFor(id, dto.parts)
    if (roster.length === 0) throw AppException.conflict('Chưa giao cho học viên nào.')
    const pending = roster.filter((s) => s.status !== 'COMPLETED')
    if (pending.length > 0) {
      throw AppException.conflict(`Còn ${pending.length} học viên chưa hoàn thành. Báo cáo xuất khi tất cả đã nộp hoặc hết giờ.`)
    }

    const attemptIds = roster.flatMap((s) => (s.attemptId ? [s.attemptId] : []))
    const attemptRows = attemptIds.length ? await this.db.select().from(attempts).where(inArray(attempts.id, attemptIds)) : []
    const attemptByUser = new Map(attemptRows.map((t) => [t.userId, t]))
    const scope = await this.reportQuestions(row.examId, row.partCodes)
    const questionIds = scope.map((q) => q.id)
    const keyRows = questionIds.length
      ? await this.db
          .select({ questionId: questionOptions.questionId, optionKey: questionOptions.optionKey })
          .from(questionOptions)
          .where(and(inArray(questionOptions.questionId, questionIds), eq(questionOptions.isCorrect, true)))
      : []
    const correctKeys: Record<string, string> = {}
    for (const key of keyRows) correctKeys[key.questionId] = key.optionKey
    const answerRows = attemptIds.length
      ? await this.db
          .select({
            attemptId: attemptAnswers.attemptId,
            questionId: attemptAnswers.questionId,
            selected: questionOptions.optionKey,
          })
          .from(attemptAnswers)
          .leftJoin(questionOptions, eq(questionOptions.id, attemptAnswers.selectedOptionId))
          .where(inArray(attemptAnswers.attemptId, attemptIds))
      : []
    const answersByAttempt = new Map<string, Record<string, string | null>>()
    for (const answer of answerRows) {
      const bag = answersByAttempt.get(answer.attemptId) ?? {}
      bag[answer.questionId] = answer.selected
      answersByAttempt.set(answer.attemptId, bag)
    }

    const students: ReportStudent[] = roster.map((s) => {
      const attempt = attemptByUser.get(s.studentId)
      return {
        fullName: s.fullName,
        listeningScore: attempt?.listeningScore ?? null,
        readingScore: attempt?.readingScore ?? null,
        totalScore: attempt?.totalScore ?? null,
        answers: attempt ? (answersByAttempt.get(attempt.id) ?? {}) : {},
      }
    })
    const body = await buildAssignmentReport({ examTitle: dto.examTitle || dto.title, questions: scope, correctKeys, students })
    return { body, filename: `ket-qua-${fileSlug(dto.title)}.xlsx` }
  }

  async publish(actor: Actor, id: string): Promise<AssignmentDto> {
    const row = await this.requireRow(id)
    if (row.status === 'PUBLISHED') return (await this.toDtos([row]))[0]
    if (row.status === 'CLOSED') throw AppException.conflict('Bài tập đã đóng')
    if (row.assignmentKind !== 'VOCAB_GAME') {
      if (!row.examId) throw AppException.badRequest('Bài tập thiếu đề thi gốc.')
      await this.requirePublishedExam(row.examId)
    }
    await this.db.update(assignments).set({ status: 'PUBLISHED', publishedAt: new Date(), updatedAt: new Date() }).where(eq(assignments.id, id))
    await this.audit.log({ action: 'ASSIGNMENT_PUBLISHED', actorId: actor.id, entityType: 'assignment', entityId: id, ip: actor.ip })
    return (await this.toDtos([await this.requireRow(id)]))[0]
  }

  /** Listening file for this homework. Students hear it for every Listening part in the assignment. */
  async uploadAudio(actor: Actor, id: string, raw: unknown, contentType: string, filename: string) {
    if (!this.assetStore.enabled) throw AppException.badRequest('Chưa cấu hình kho file. Không lưu được audio.')
    const row = await this.requireRow(id)
    if (row.assignmentKind === 'VOCAB_GAME' || !row.examId) {
      throw AppException.badRequest('Bài tập trò chơi từ vựng không dùng file nghe.')
    }
    const selected = (await this.examPartsOf(row.examId)).filter((p) => row.partCodes.includes(p.code))
    if (!selected.some((p) => p.skill === 'LISTENING')) throw AppException.badRequest('Bài tập này không có part Listening.')
    const body = Buffer.isBuffer(raw) ? raw : null
    if (!body || body.length === 0) throw AppException.badRequest('Thiếu file nghe.')
    if (body.length > MAX_AUDIO_BYTES) throw AppException.badRequest('File nghe quá lớn (tối đa 80MB).')
    const mime = audioMime(contentType, filename)
    if (!mime) throw AppException.badRequest('Chỉ nhận file mp3, m4a hoặc wav.')

    const ext = mime === 'audio/mpeg' ? 'mp3' : mime === 'audio/mp4' ? 'm4a' : mime === 'audio/wav' ? 'wav' : 'webm'
    const objectKey = `assignments/${id}/audio/${Date.now()}.${ext}`
    const assetId = await this.storeObject(actor, objectKey, body, mime, filename)
    await this.db.update(assignments).set({ audioAssetId: assetId, updatedAt: new Date() }).where(eq(assignments.id, id))
    await this.audit.log({ action: 'ASSIGNMENT_AUDIO_SET', actorId: actor.id, entityType: 'assignment', entityId: id, metadata: { assetId }, ip: actor.ip })
    return { ok: true as const }
  }

  /** One scanned exam page. Students see these while doing the homework. */
  async uploadImage(actor: Actor, id: string, raw: unknown, contentType: string, filename: string) {
    if (!this.assetStore.enabled) throw AppException.badRequest('Chưa cấu hình kho file. Không lưu được ảnh.')
    const row = await this.requireRow(id)
    if (row.assignmentKind === 'VOCAB_GAME') {
      throw AppException.badRequest('Bài tập trò chơi từ vựng không dùng ảnh đề.')
    }
    const body = Buffer.isBuffer(raw) ? raw : null
    if (!body || body.length === 0) throw AppException.badRequest('Thiếu ảnh đề.')
    if (body.length > MAX_IMAGE_BYTES) throw AppException.badRequest('Mỗi ảnh tối đa 8MB.')
    const mime = imageMime(contentType, filename)
    if (!mime) throw AppException.badRequest('Chỉ nhận ảnh jpg, png hoặc webp.')
    const [{ n }] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(assignmentImages)
      .where(eq(assignmentImages.assignmentId, id))
    if (n >= MAX_IMAGES) throw AppException.badRequest(`Mỗi bài tập tối đa ${MAX_IMAGES} ảnh.`)

    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'
    const objectKey = `assignments/${id}/images/${Date.now()}.${ext}`
    const assetId = await this.storeObject(actor, objectKey, body, mime, filename)
    await this.db.insert(assignmentImages).values({ assignmentId: id, assetId, displayOrder: n })
    await this.audit.log({ action: 'ASSIGNMENT_IMAGE_ADDED', actorId: actor.id, entityType: 'assignment', entityId: id, metadata: { assetId }, ip: actor.ip })
    return { ok: true as const, imageCount: n + 1 }
  }

  async close(actor: Actor, id: string): Promise<AssignmentDto> {
    const row = await this.requireRow(id)
    if (row.status === 'DRAFT') throw AppException.conflict('Chỉ đóng bài tập đã giao')
    await this.db.update(assignments).set({ status: 'CLOSED', updatedAt: new Date() }).where(eq(assignments.id, id))
    await this.audit.log({ action: 'ASSIGNMENT_CLOSED', actorId: actor.id, entityType: 'assignment', entityId: id, ip: actor.ip })
    return (await this.toDtos([await this.requireRow(id)]))[0]
  }

  async update(actor: Actor, id: string, input: UpdateAssignmentInput): Promise<AssignmentDto> {
    await this.requireRow(id)
    const dueAt = input.dueAt ? new Date(input.dueAt) : null
    if (dueAt && Number.isNaN(dueAt.getTime())) throw AppException.badRequest('Ngày hạn không hợp lệ')
    await this.db.update(assignments).set({ dueAt, updatedAt: new Date() }).where(eq(assignments.id, id))
    await this.audit.log({
      action: 'ASSIGNMENT_UPDATED',
      actorId: actor.id,
      entityType: 'assignment',
      entityId: id,
      metadata: { dueAt: dueAt?.toISOString() ?? null },
      ip: actor.ip,
    })
    return (await this.toDtos([await this.requireRow(id)]))[0]
  }

  async reopen(actor: Actor, id: string): Promise<AssignmentDto> {
    const row = await this.requireRow(id)
    if (row.status === 'PUBLISHED') return (await this.toDtos([row]))[0]
    if (row.assignmentKind !== 'VOCAB_GAME') {
      if (!row.examId) throw AppException.conflict('Bài tập thiếu đề gốc.')
      const [exam] = await this.db.select().from(exams).where(eq(exams.id, row.examId)).limit(1)
      const validFillDraft = exam?.source === FILL_EXAM_SOURCE && exam.status === 'DRAFT'
      if (!exam || (exam.status !== 'PUBLISHED' && !validFillDraft)) {
        throw AppException.conflict('Đề gốc đã lưu trữ hoặc chưa xuất bản, không thể mở lại bài tập.')
      }
    }
    await this.db
      .update(assignments)
      .set({ status: 'PUBLISHED', publishedAt: row.publishedAt ?? new Date(), updatedAt: new Date() })
      .where(eq(assignments.id, id))
    await this.audit.log({ action: 'ASSIGNMENT_REOPENED', actorId: actor.id, entityType: 'assignment', entityId: id, ip: actor.ip })
    return (await this.toDtos([await this.requireRow(id)]))[0]
  }

  async remove(actor: Actor, id: string): Promise<void> {
    const row = await this.requireRow(id)
    const exam = row.examId
      ? (await this.db.select().from(exams).where(eq(exams.id, row.examId)).limit(1))[0] ?? null
      : null
    const imageRows = await this.db
      .select({ assetId: assignmentImages.assetId })
      .from(assignmentImages)
      .where(eq(assignmentImages.assignmentId, id))

    const assetIds: string[] = []
    if (row.audioAssetId) assetIds.push(row.audioAssetId)
    for (const img of imageRows) assetIds.push(img.assetId)

    let deleteDraftFillExam = false
    if (row.examId && exam?.source === FILL_EXAM_SOURCE && exam.status === 'DRAFT') {
      const [{ n }] = await this.db
        .select({ n: sql<number>`count(*)::int` })
        .from(assignments)
        .where(and(eq(assignments.examId, row.examId), ne(assignments.id, id)))
      if (n === 0) {
        deleteDraftFillExam = true
        if (exam.sourceAssetId) assetIds.push(exam.sourceAssetId)
      }
    }

    await this.db.transaction(async (tx) => {
      await tx.delete(attempts).where(eq(attempts.assignmentId, id))
      await tx.delete(assignments).where(eq(assignments.id, id))
      if (deleteDraftFillExam && row.examId) {
        await tx.delete(attempts).where(eq(attempts.examId, row.examId))
        await tx.delete(exams).where(eq(exams.id, row.examId))
      }
    })

    await this.assetStore.discard(assetIds)
    await this.audit.log({
      action: 'ASSIGNMENT_DELETED',
      actorId: actor.id,
      entityType: 'assignment',
      entityId: id,
      metadata: { title: row.title, examId: row.examId },
      ip: actor.ip,
    })
  }

  private async requireRow(id: string): Promise<AssignmentRow> {
    const [row] = await this.db.select().from(assignments).where(eq(assignments.id, id)).limit(1)
    if (!row) throw AppException.notFound('Không tìm thấy bài tập')
    return row
  }

  private async requirePublishedExam(examId: string) {
    const [exam] = await this.db.select().from(exams).where(eq(exams.id, examId)).limit(1)
    if (!exam) throw AppException.notFound('Không tìm thấy đề thi')
    if (exam.status !== 'PUBLISHED') throw AppException.badRequest('Chỉ giao được đề đã xuất bản trong ngân hàng')
    return exam
  }

  private async resolveStudents(actor: Actor, target: { studentIds?: string[]; classIds?: string[] }): Promise<string[]> {
    const hasClassIds = Boolean(target.classIds && target.classIds.length > 0)
    const hasStudentIds = Boolean(target.studentIds && target.studentIds.length > 0)

    if (!hasClassIds && !hasStudentIds) {
      if (actor.role === 'TEACHER') return this.teacherStudentIds(actor.id)
      const rows = await this.db.select({ id: users.id }).from(users).where(and(eq(users.role, 'STUDENT'), eq(users.status, 'ACTIVE')))
      return rows.map((r) => r.id)
    }

    const picked = new Set<string>()

    if (hasClassIds) {
      const uniqueClassIds = [...new Set(target.classIds!)]
      const existingClasses = await this.db
        .select({ id: classes.id })
        .from(classes)
        .where(inArray(classes.id, uniqueClassIds))
      if (existingClasses.length !== uniqueClassIds.length) {
        throw AppException.badRequest('Danh sách lớp không hợp lệ')
      }
      if (actor.role === 'TEACHER') {
        const managed = await this.db
          .select({ classId: classTeachers.classId })
          .from(classTeachers)
          .where(and(eq(classTeachers.userId, actor.id), inArray(classTeachers.classId, uniqueClassIds)))
        if (managed.length !== uniqueClassIds.length) {
          throw AppException.badRequest('Bạn không phụ trách lớp đã chọn')
        }
      }
      const classStudents = await this.db
        .select({ id: users.id })
        .from(classMembers)
        .innerJoin(users, eq(users.id, classMembers.userId))
        .where(and(inArray(classMembers.classId, uniqueClassIds), eq(users.role, 'STUDENT'), eq(users.status, 'ACTIVE')))
      for (const row of classStudents) picked.add(row.id)
    }

    if (hasStudentIds) {
      const uniqueStudentIds = [...new Set(target.studentIds!)]
      const scope = actor.role === 'TEACHER' ? await this.teacherStudentIds(actor.id) : null
      if (scope && uniqueStudentIds.some((id) => !scope.includes(id))) {
        throw AppException.badRequest('Danh sách học viên không hợp lệ')
      }
      const rows = await this.db
        .select({ id: users.id })
        .from(users)
        .where(and(inArray(users.id, uniqueStudentIds), eq(users.role, 'STUDENT'), eq(users.status, 'ACTIVE')))
      if (rows.length !== uniqueStudentIds.length) {
        throw AppException.badRequest('Danh sách học viên không hợp lệ')
      }
      for (const row of rows) picked.add(row.id)
    }

    return [...picked]
  }

  /** Active students in the classes this teacher manages. */
  private async teacherStudentIds(teacherId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: users.id })
      .from(classMembers)
      .innerJoin(classTeachers, eq(classTeachers.classId, classMembers.classId))
      .innerJoin(users, eq(users.id, classMembers.userId))
      .where(and(eq(classTeachers.userId, teacherId), eq(users.role, 'STUDENT'), eq(users.status, 'ACTIVE')))
    return rows.map((row) => row.id)
  }

  private async storeObject(actor: Actor, objectKey: string, body: Buffer, mime: string, filename: string): Promise<string> {
    try {
      return await this.assetStore.store({ objectKey, body, mimeType: mime, originalFilename: filename, uploadedBy: actor.id })
    } catch {
      throw AppException.badRequest('Không lưu được file. Kiểm tra cấu hình kho file.')
    }
  }

  private async examPartsWithAudioOf(examId: string): Promise<Array<{ dto: ExamPartDto; audio: AudioPartInfo }>> {
    const rows = await this.db
      .select({ ep: examParts, part: parts, skill: skills.code })
      .from(examParts)
      .innerJoin(parts, eq(parts.id, examParts.partId))
      .innerJoin(skills, eq(skills.id, parts.skillId))
      .where(eq(examParts.examId, examId))
      .orderBy(asc(examParts.displayOrder))
    return rows.map((x) => ({
      dto: {
        code: x.part.code,
        name: x.part.name,
        skill: x.skill as Skill,
        questionStart: x.ep.questionStart,
        questionEnd: x.ep.questionEnd,
        questionCount: x.ep.questionEnd - x.ep.questionStart + 1,
      },
      audio: {
        code: x.part.code,
        skill: x.skill,
        audioAssetId: x.ep.audioAssetId,
      },
    }))
  }

  private async examPartsOf(examId: string): Promise<ExamPartDto[]> {
    const rows = await this.examPartsWithAudioOf(examId)
    return rows.map((r) => r.dto)
  }

  private async toDtos(rows: AssignmentRow[], studentId?: string): Promise<AssignmentDto[]> {
    if (!rows.length) return []
    const ids = rows.map((r) => r.id)
    await this.closeTimedOut(ids, studentId)
    const examIds = [...new Set(rows.map((r) => r.examId).filter((x): x is string => Boolean(x)))]
    const examRows = examIds.length ? await this.db.select().from(exams).where(inArray(exams.id, examIds)) : []
    const examById = new Map(examRows.map((e) => [e.id, e]))
    const partsByExam = new Map<string, Array<{ dto: ExamPartDto; audio: AudioPartInfo }>>()
    for (const examId of examIds) partsByExam.set(examId, await this.examPartsWithAudioOf(examId))

    const countRows = await this.db
      .select({ assignmentId: assignmentStudents.assignmentId, n: sql<number>`count(*)::int` })
      .from(assignmentStudents)
      .where(inArray(assignmentStudents.assignmentId, ids))
      .groupBy(assignmentStudents.assignmentId)
    const studentCount = new Map(countRows.map((r) => [r.assignmentId, r.n]))

    const submittedRows = await this.db
      .select({ assignmentId: attempts.assignmentId, n: sql<number>`count(*)::int` })
      .from(attempts)
      .where(and(inArray(attempts.assignmentId, ids), inArray(attempts.status, ['SUBMITTED', 'EXPIRED'])))
      .groupBy(attempts.assignmentId)
    const submittedVocabRows = await this.db
      .select({ assignmentId: assignmentVocabSubmissions.assignmentId, n: sql<number>`count(*)::int` })
      .from(assignmentVocabSubmissions)
      .where(inArray(assignmentVocabSubmissions.assignmentId, ids))
      .groupBy(assignmentVocabSubmissions.assignmentId)
    const submittedCount = new Map<string, number>()
    for (const r of submittedRows) {
      if (r.assignmentId) submittedCount.set(r.assignmentId, (submittedCount.get(r.assignmentId) ?? 0) + r.n)
    }
    for (const r of submittedVocabRows) {
      submittedCount.set(r.assignmentId, (submittedCount.get(r.assignmentId) ?? 0) + r.n)
    }

    const imageRows = await this.db
      .select({ assignmentId: assignmentImages.assignmentId, n: sql<number>`count(*)::int` })
      .from(assignmentImages)
      .where(inArray(assignmentImages.assignmentId, ids))
      .groupBy(assignmentImages.assignmentId)
    const imageCount = new Map(imageRows.map((r) => [r.assignmentId, r.n]))

    const classRows = await this.db
      .selectDistinct({
        assignmentId: assignmentStudents.assignmentId,
        id: classes.id,
        name: classes.name,
      })
      .from(assignmentStudents)
      .innerJoin(classMembers, eq(classMembers.userId, assignmentStudents.userId))
      .innerJoin(classes, eq(classes.id, classMembers.classId))
      .where(inArray(assignmentStudents.assignmentId, ids))
      .orderBy(asc(classes.name))
    const classesByAssignment = new Map<string, Array<{ id: string; name: string }>>()
    for (const row of classRows) {
      const list = classesByAssignment.get(row.assignmentId) ?? []
      list.push({ id: row.id, name: row.name })
      classesByAssignment.set(row.assignmentId, list)
    }

    const myAttempts = studentId
      ? await this.db
          .select()
          .from(attempts)
          .where(and(eq(attempts.userId, studentId), inArray(attempts.assignmentId, ids)))
          .orderBy(desc(attempts.startedAt))
      : []

    const myVocabSubs = studentId
      ? await this.db
          .select()
          .from(assignmentVocabSubmissions)
          .where(and(eq(assignmentVocabSubmissions.userId, studentId), inArray(assignmentVocabSubmissions.assignmentId, ids)))
      : []
    const myVocabSubByAsg = new Map(myVocabSubs.map((s) => [s.assignmentId, s]))

    return rows.map((a) => {
      const kind: AssignmentKind = a.assignmentKind === 'VOCAB_GAME' ? 'VOCAB_GAME' : 'EXAM'
      if (kind === 'VOCAB_GAME') {
        const cfg = a.vocabGameConfig
        const sub = myVocabSubByAsg.get(a.id)
        const myStatus: StudentAssignmentStatus = sub
          ? 'COMPLETED'
          : a.dueAt && a.dueAt.getTime() < Date.now()
            ? 'OVERDUE'
            : 'ASSIGNED'
        return {
          id: a.id,
          kind,
          title: a.title,
          description: a.description,
          examId: null,
          examTitle: cfg ? `${cfg.vocabSetTitle} · Unit ${cfg.unitIndex}` : '',
          examCode: '',
          partCodes: [],
          parts: [],
          durationSeconds: 0,
          dueAt: a.dueAt?.toISOString() ?? null,
          status: a.status,
          publishedAt: a.publishedAt?.toISOString() ?? null,
          createdAt: a.createdAt.toISOString(),
          studentCount: studentCount.get(a.id) ?? 0,
          submittedCount: submittedCount.get(a.id) ?? 0,
          hasAudio: false,
          audioReady: true,
          imageCount: 0,
          classes: classesByAssignment.get(a.id) ?? [],
          wholeExam: false,
          fillBlank: false,
          inBank: false,
          vocabGame: cfg ?? null,
          reward: a.rewardConfig ?? null,
          myProgress: studentId
            ? {
                status: myStatus,
                attemptId: null,
                answeredCount: sub ? sub.totalItems : 0,
                totalQuestions: sub ? sub.totalItems : (cfg?.wordCount ?? 0),
                score: sub ? sub.score : null,
                rewardGranted: sub ? sub.rewardGranted : false,
              }
            : undefined,
        }
      }

      const exam = a.examId ? examById.get(a.examId) : undefined
      const examPartEntries = a.examId ? (partsByExam.get(a.examId) ?? []) : []
      const allParts = examPartEntries.map((x) => x.dto)
      const allAudioParts = examPartEntries.map((x) => x.audio)
      const selected = allParts.filter((p) => a.partCodes.includes(p.code))
      const listeningSelected = selected.filter((p) => p.skill === 'LISTENING')
      let audioReady = true
      if (listeningSelected.length > 0 && a.audioAssetId === null) {
        const planned = planAudioTracks({
          examAssetId: exam?.audioAssetId ?? null,
          examParts: allAudioParts,
          scopeCodes: a.partCodes,
        })
        const covered = new Set(planned.flatMap((t) => t.partCodes))
        audioReady = listeningSelected.every((lp) => covered.has(lp.code))
      }
      const totalQuestions = selected.reduce((s, p) => s + p.questionCount, 0)
      const mine = myAttempts.find((t) => t.assignmentId === a.id)
      const myStatus = this.deriveStatus(mine?.status ?? null, a.dueAt)
      return {
        id: a.id,
        kind,
        title: a.title,
        description: a.description,
        examId: a.examId,
        examTitle: exam?.title ?? '',
        examCode: exam?.code ?? '',
        partCodes: a.partCodes,
        parts: selected,
        durationSeconds: a.durationSeconds,
        dueAt: a.dueAt?.toISOString() ?? null,
        status: a.status,
        publishedAt: a.publishedAt?.toISOString() ?? null,
        createdAt: a.createdAt.toISOString(),
        studentCount: studentCount.get(a.id) ?? 0,
        submittedCount: submittedCount.get(a.id) ?? 0,
        hasAudio: a.audioAssetId !== null,
        audioReady,
        imageCount: imageCount.get(a.id) ?? 0,
        classes: classesByAssignment.get(a.id) ?? [],
        wholeExam: allParts.length > 0 && allParts.every((p) => p.code.startsWith('PART_') && a.partCodes.includes(p.code)),
        fillBlank: exam?.source === FILL_EXAM_SOURCE || selected.some((p) => p.code === FILL_PART_CODE),
        inBank: exam?.status === 'PUBLISHED',
        vocabGame: null,
        reward: null,
        myProgress: studentId
          ? {
              status: myStatus,
              attemptId: mine?.id ?? null,
              answeredCount: (mine?.correctCount ?? 0) + (mine?.incorrectCount ?? 0) + (mine?.unansweredCount ?? 0) || 0,
              totalQuestions: mine?.totalQuestions ?? totalQuestions,
            }
          : undefined,
      }
    })
  }

  private async progressFor(assignmentId: string, selectedParts: ExamPartDto[]): Promise<AssignmentProgressDto[]> {
    const totalQuestions = selectedParts.reduce((s, p) => s + p.questionCount, 0)
    const [asg] = await this.db.select().from(assignments).where(eq(assignments.id, assignmentId)).limit(1)
    const roster = await this.db
      .select({ id: users.id, fullName: users.fullName, studentCode: users.studentCode })
      .from(assignmentStudents)
      .innerJoin(users, eq(users.id, assignmentStudents.userId))
      .where(eq(assignmentStudents.assignmentId, assignmentId))
      .orderBy(asc(users.fullName))

    if (asg?.assignmentKind === 'VOCAB_GAME') {
      const subRows = await this.db
        .select()
        .from(assignmentVocabSubmissions)
        .where(eq(assignmentVocabSubmissions.assignmentId, assignmentId))
      const subByUser = new Map(subRows.map((r) => [r.userId, r]))
      const fallbackTotal = asg.vocabGameConfig?.wordCount ?? 0
      return roster.map((s) => {
        const sub = subByUser.get(s.id)
        return {
          studentId: s.id,
          fullName: s.fullName,
          studentCode: s.studentCode,
          status: sub ? 'COMPLETED' : asg.dueAt && asg.dueAt.getTime() < Date.now() ? 'OVERDUE' : 'ASSIGNED',
          attemptId: null,
          answeredCount: sub ? sub.totalItems : 0,
          totalQuestions: sub ? sub.totalItems : fallbackTotal,
          correctCount: sub ? sub.score : null,
          submittedAt: sub ? sub.completedAt.toISOString() : null,
          totalScore: null,
          focusLeaveCount: null,
        }
      })
    }

    const attemptRows = await this.db.select().from(attempts).where(eq(attempts.assignmentId, assignmentId)).orderBy(desc(attempts.startedAt))
    const latest = new Map<string, (typeof attemptRows)[number]>()
    for (const t of attemptRows) if (!latest.has(t.userId)) latest.set(t.userId, t)
    const doneIds = [...latest.values()].filter((t) => t.status === 'SUBMITTED' || t.status === 'EXPIRED').map((t) => t.id)
    const focusRows = doneIds.length
      ? await this.db
          .select({ attemptId: attemptFocusLeaves.attemptId, n: sql<number>`count(*)::int` })
          .from(attemptFocusLeaves)
          .where(and(inArray(attemptFocusLeaves.attemptId, doneIds), sql`coalesce(${attemptFocusLeaves.awaySeconds}, 0) >= ${FOCUS_MIN_AWAY_SECONDS}`))
          .groupBy(attemptFocusLeaves.attemptId)
      : []
    const focusByAttempt = new Map(focusRows.map((r) => [r.attemptId, Number(r.n)]))

    return roster.map((s) => {
      const t = latest.get(s.id)
      const done = t?.status === 'SUBMITTED' || t?.status === 'EXPIRED'
      const answered = done ? (t!.correctCount ?? 0) + (t!.incorrectCount ?? 0) + (t!.unansweredCount ?? 0) : 0
      return {
        studentId: s.id,
        fullName: s.fullName,
        studentCode: s.studentCode,
        status: this.deriveStatus(t?.status ?? null, asg?.dueAt ?? null),
        attemptId: t?.id ?? null,
        answeredCount: done ? answered : 0,
        totalQuestions: t?.totalQuestions ?? totalQuestions,
        correctCount: done ? (t!.correctCount ?? 0) : null,
        submittedAt: t?.submittedAt?.toISOString() ?? null,
        totalScore: done ? (t!.totalScore ?? null) : null,
        focusLeaveCount: done && t ? (focusByAttempt.get(t.id) ?? 0) : null,
      }
    })
  }

  /** Turns in-progress sittings into scored results once their clock has run out. */
  private async closeTimedOut(assignmentIds: string[], userId?: string) {
    const filters = [inArray(attempts.assignmentId, assignmentIds), eq(attempts.status, 'IN_PROGRESS')]
    if (userId) filters.push(eq(attempts.userId, userId))
    const open = await this.db.select().from(attempts).where(and(...filters))
    for (const row of open) await this.attemptsService.closeIfPastDeadline(row)
  }

  private async reportQuestions(examId: string, partCodes: string[]): Promise<ReportQuestion[]> {
    if (partCodes.length === 0) return []
    const rows = await this.db
      .select({ id: questions.id, number: questions.questionNumber, partCode: parts.code, skill: skills.code })
      .from(questions)
      .innerJoin(examParts, eq(examParts.id, questions.examPartId))
      .innerJoin(parts, eq(parts.id, examParts.partId))
      .innerJoin(skills, eq(skills.id, parts.skillId))
      .where(and(eq(examParts.examId, examId), inArray(parts.code, partCodes)))
      .orderBy(asc(examParts.displayOrder), asc(questions.questionNumber))
    const numbers = rows.map((r) => r.number)
    const unique = new Set(numbers).size === numbers.length
    return rows.map((r, index) => ({
      id: r.id,
      number: unique ? r.number : index + 1,
      partCode: r.partCode,
      skill: r.skill === 'LISTENING' ? 'LISTENING' : 'READING',
    }))
  }

  private deriveStatus(attemptStatus: string | null, dueAt: Date | null): StudentAssignmentStatus {
    if (attemptStatus === 'SUBMITTED' || attemptStatus === 'EXPIRED') return 'COMPLETED'
    if (attemptStatus === 'IN_PROGRESS') return 'IN_PROGRESS'
    if (dueAt && dueAt.getTime() < Date.now()) return 'OVERDUE'
    return 'ASSIGNED'
  }
}

const MAX_AUDIO_BYTES = 80 * 1024 * 1024
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_IMAGES = 20

function audioMime(contentType: string, filename: string): string | null {
  const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? ''
  if (mime === 'audio/mpeg' || mime === 'audio/mp3') return 'audio/mpeg'
  if (mime === 'audio/mp4' || mime === 'audio/m4a' || mime === 'audio/x-m4a') return 'audio/mp4'
  if (mime === 'audio/wav' || mime === 'audio/wave' || mime === 'audio/x-wav') return 'audio/wav'
  if (mime === 'audio/webm') return 'audio/webm'
  const ext = filename.split('.').pop()?.toLowerCase()
  if (ext === 'mp3') return 'audio/mpeg'
  if (ext === 'm4a' || ext === 'mp4') return 'audio/mp4'
  if (ext === 'wav') return 'audio/wav'
  return null
}

function fileSlug(title: string) {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return slug || 'bo-de'
}

function imageMime(contentType: string, filename: string): string | null {
  const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? ''
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'image/jpeg'
  if (mime === 'image/png') return 'image/png'
  if (mime === 'image/webp') return 'image/webp'
  const ext = filename.split('.').pop()?.toLowerCase()
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
  if (ext === 'png') return 'image/png'
  if (ext === 'webp') return 'image/webp'
  return null
}
