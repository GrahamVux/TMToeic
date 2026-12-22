import { Inject, Injectable } from '@nestjs/common'
import {
  batchSaveNotebookSchema,
  commitVocabSchema,
  completeVocabGameSchema,
  createVocabEntrySchema,
  grammarLessonSchema,
  grammarProgressSchema,
  NOTEBOOK_CARD_COLORS,
  notebookPhrase,
  reviewCardSchema,
  saveNotebookSchema,
  saveReadingMarkSchema,
  UNASSIGNED_VOCAB_SET,
  updateNotebookSchema,
  updateVocabEntrySchema,
  VOCAB_GAME_DAILY_XP_CAP,
  VOCAB_UNIT_SIZE,
  type BatchSaveNotebookResult,
  type CompleteVocabGameResultDto,
  type NotebookCardColor,
  type VocabCourseDto,
  type VocabGameKind,
  type VocabGameStatusDto,
  type VocabImportTarget,
  type VocabPreviewDto,
  type VocabSetCardDto,
  type VocabUnitDetailDto,
  type ReadingMarkDto,
  type FlashcardDeckDto,
  type FlashcardDto,
  type GrammarLessonDto,
  type NotebookEntryDto,
  type NotebookImportResult,
  type NotebookListDto,
  type SaveNotebookResult,
  type StudyOverviewDto,
  type VocabImportResult,
  type VocabListDto,
} from '@toeic/shared'
import { and, asc, desc, eq, ilike, inArray, isNull, lte, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { AuditService } from '../audit/audit.service'
import { AppException } from '../common/app-exception'
import { parse } from '../common/zod'
import { DB, type Db } from '../db/database.module'
import { attempts, cardReviews, grammarLessonFiles, grammarLessons, grammarProgress, notebookEntries, readingMarks, vocabEntries, vocabGameLogs, vocabSets, vocabUnits } from '../db/schema'
import { readVocabSheet, simpleVocabTemplate, vocabTemplate, VocabSheetError, type VocabSheet } from './vocab-sheet'

type Actor = { id: string; ip?: string }
const MAX_XLSX_BYTES = 8 * 1024 * 1024
const MAX_PDF_BYTES = 15 * 1024 * 1024
const COLOR_SET = new Set<string>(NOTEBOOK_CARD_COLORS)
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
const localDay = (d: Date) => dayFormat.format(d)

function normalizeColor(raw: string | null | undefined): NotebookCardColor {
  return raw && COLOR_SET.has(raw) ? (raw as NotebookCardColor) : 'default'
}

function schedule(previous: { intervalDays: number; repetitions: number } | undefined, result: 'AGAIN' | 'GOOD') {
  if (result === 'AGAIN') return { intervalDays: 0, repetitions: 0, dueAt: new Date() }
  const repetitions = (previous?.repetitions ?? 0) + 1
  const intervalDays = repetitions === 1 ? 1 : repetitions === 2 ? 3 : Math.min(60, Math.max(1, (previous?.intervalDays || 1) * 2))
  return { intervalDays, repetitions, dueAt: new Date(Date.now() + intervalDays * 86_400_000) }
}

@Injectable()
export class StudyService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async overview(userId: string): Promise<StudyOverviewDto> {
    const [vocabTotal, catalogDue, catalogNew, notebook, grammarTotal, grammarCompleted] = await Promise.all([
      this.count(vocabEntries),
      this.catalogCounts(userId),
      this.catalogNewCount(userId),
      this.notebookSummary(userId),
      this.count(grammarLessons),
      this.completedLessons(userId),
    ])
    return {
      vocabTotal,
      catalogDue,
      catalogNew,
      notebookTotal: notebook.total,
      notebookDue: notebook.dueCount,
      notebookMissingMeaning: notebook.missingMeaning,
      grammarTotal,
      grammarCompleted,
    }
  }

  async listVocab(query: string, opts?: { userId?: string; setId?: string; unit?: string }): Promise<VocabListDto> {
    const q = query.trim().slice(0, 80)
    const pattern = q ? `%${q.replace(/[%_]/g, '')}%` : ''
    const qCond = pattern ? or(ilike(vocabEntries.word, pattern), ilike(vocabEntries.meaning, pattern)) : undefined

    let unitNum: number | undefined
    if (opts?.unit !== undefined) {
      const parsed = Number(opts.unit)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
        throw AppException.badRequest('Unit không hợp lệ.')
      }
      unitNum = parsed
    }

    const savedSet = opts?.userId
      ? new Set(
          (
            await this.db
              .select({ vocabEntryId: notebookEntries.vocabEntryId, wordKey: notebookEntries.wordKey, pos: notebookEntries.partOfSpeech })
              .from(notebookEntries)
              .where(eq(notebookEntries.userId, opts.userId))
          ).flatMap((r) => [r.vocabEntryId ?? '', `${r.wordKey}\0${r.pos.toLowerCase()}`]),
        )
      : null

    const savedFlag = (id: string, word: string, pos: string) =>
      savedSet ? { savedInNotebook: savedSet.has(id) || savedSet.has(`${word.toLowerCase()}\0${pos.toLowerCase()}`) } : {}

    if (opts?.setId === UNASSIGNED_VOCAB_SET) {
      type UnassignedRow = { id: string; word: string; partOfSpeech: string; meaning: string; example: string; unit: number }
      const [countRow] = await this.db
        .select({ n: sql<number>`count(*)::int` })
        .from(vocabEntries)
        .where(isNull(vocabEntries.setId))
      const unitFilter = unitNum !== undefined ? sql`and unit = ${unitNum}` : sql``
      const qFilter = pattern ? sql`and (word ilike ${pattern} or meaning ilike ${pattern})` : sql``
      const result = (await this.db.execute(sql`
        with numbered as (
          select id, word, part_of_speech, meaning, example,
            ((row_number() over (order by word_key, id) - 1) / ${sql.raw(String(VOCAB_UNIT_SIZE))}) + 1 as unit
          from vocab_entries
          where set_id is null
        )
        select id, word, part_of_speech as "partOfSpeech", meaning, example, unit::int as unit
        from numbered
        where true ${unitFilter} ${qFilter}
        order by word asc
        limit 2000
      `)) as unknown as { rows: UnassignedRow[] }
      return {
        total: countRow?.n ?? 0,
        items: result.rows.map((row) => ({
          id: row.id,
          word: row.word,
          partOfSpeech: row.partOfSpeech,
          meaning: row.meaning,
          example: row.example ?? '',
          set: { topic: 'Chưa gắn bộ', title: 'Kho từ chung', unit: row.unit },
          ...savedFlag(row.id, row.word, row.partOfSpeech),
        })),
      }
    }

    if (opts?.setId) {
      if (!z.uuid().safeParse(opts.setId).success) {
        throw AppException.badRequest('Mã bộ từ không hợp lệ.')
      }
      const conditions = [eq(vocabEntries.setId, opts.setId)]
      if (unitNum !== undefined) conditions.push(eq(vocabUnits.position, unitNum))
      if (qCond) conditions.push(qCond)

      const [countRow, items] = await Promise.all([
        this.db.select({ n: sql<number>`count(*)::int` }).from(vocabEntries).where(eq(vocabEntries.setId, opts.setId)),
        this.db
          .select({ entry: vocabEntries, topic: vocabSets.topic, title: vocabSets.title, position: vocabUnits.position })
          .from(vocabEntries)
          .leftJoin(vocabSets, eq(vocabEntries.setId, vocabSets.id))
          .leftJoin(vocabUnits, eq(vocabEntries.unitId, vocabUnits.id))
          .where(and(...conditions))
          .orderBy(asc(vocabEntries.word))
          .limit(2000),
      ])
      return {
        total: countRow[0]?.n ?? 0,
        items: items.map((row) => ({
          id: row.entry.id,
          word: row.entry.word,
          partOfSpeech: row.entry.partOfSpeech,
          meaning: row.entry.meaning,
          example: row.entry.example,
          set: row.topic && row.title ? { topic: row.topic, title: row.title, unit: row.position ?? 1 } : null,
          ...savedFlag(row.entry.id, row.entry.word, row.entry.partOfSpeech),
        })),
      }
    }

    const [total, items] = await Promise.all([
      this.count(vocabEntries),
      this.db
        .select({ entry: vocabEntries, topic: vocabSets.topic, title: vocabSets.title, position: vocabUnits.position })
        .from(vocabEntries)
        .leftJoin(vocabSets, eq(vocabEntries.setId, vocabSets.id))
        .leftJoin(vocabUnits, eq(vocabEntries.unitId, vocabUnits.id))
        .where(qCond)
        .orderBy(asc(vocabEntries.word))
        .limit(40),
    ])
    return {
      total,
      items: items.map((row) => ({
        id: row.entry.id,
        word: row.entry.word,
        partOfSpeech: row.entry.partOfSpeech,
        meaning: row.entry.meaning,
        example: row.entry.example,
        set: row.topic && row.title ? { topic: row.topic, title: row.title, unit: row.position ?? 1 } : null,
        ...savedFlag(row.entry.id, row.entry.word, row.entry.partOfSpeech),
      })),
    }
  }

  template() {
    return vocabTemplate()
  }

  notebookTemplate() {
    return simpleVocabTemplate()
  }

  async previewVocab(raw: unknown): Promise<VocabPreviewDto> {
    if (!Buffer.isBuffer(raw) || raw.length === 0) throw AppException.badRequest('Hãy chọn một file .xlsx.')
    if (raw.length > MAX_XLSX_BYTES) throw AppException.badRequest('File Excel quá lớn (tối đa 8MB).')
    let parsed: Awaited<ReturnType<typeof readVocabSheet>>
    try {
      parsed = await readVocabSheet(raw)
    } catch (error) {
      if (error instanceof VocabSheetError) throw AppException.badRequest(error.message)
      throw AppException.badRequest('Không đọc được file Excel. Hãy dùng định dạng .xlsx.')
    }
    const existing = await this.db.select({ wordKey: vocabEntries.wordKey, partOfSpeech: vocabEntries.partOfSpeech }).from(vocabEntries)
    const known = new Set(existing.map((row) => `${row.wordKey}\0${row.partOfSpeech.toLowerCase()}`))
    const rows = parsed.rows.map((row, index) => {
      const unit = row.unit ?? Math.floor(index / VOCAB_UNIT_SIZE) + 1
      const key = `${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`
      return {
        unit,
        word: row.word,
        partOfSpeech: row.partOfSpeech,
        meaning: row.meaning,
        example: row.example,
        status: known.has(key) ? ('UPDATE' as const) : ('NEW' as const),
      }
    })
    return {
      suggestedTitle: parsed.title,
      suggestedTopic: parsed.topic,
      structured: parsed.structured,
      skipped: parsed.skipped,
      rows,
    }
  }

  async commitVocab(actor: Actor, body: unknown): Promise<VocabImportResult> {
    const input = parse(commitVocabSchema, body)
    let setId: string
    let createdSet = false
    if (input.mode === 'new') {
      const existingSet = await this.findVocabSet(input.topic, input.title)
      if (existingSet) {
        setId = existingSet
      } else {
        setId = await this.createVocabSet(actor, input.topic, input.title)
        createdSet = true
      }
    } else {
      setId = await this.requireVocabSet(input.setId)
    }

    const dedup = new Map<string, { unit: number; word: string; partOfSpeech: string; meaning: string; example: string }>()
    let skipped = 0
    for (const r of input.rows) {
      const key = `${r.word.toLowerCase()}\0${r.partOfSpeech.toLowerCase()}`
      if (dedup.has(key)) skipped++
      dedup.set(key, {
        unit: r.unit,
        word: r.word,
        partOfSpeech: r.partOfSpeech,
        meaning: r.meaning,
        example: r.example?.trim() ?? '',
      })
    }

    const existing = await this.db.select({ id: vocabEntries.id, wordKey: vocabEntries.wordKey, partOfSpeech: vocabEntries.partOfSpeech }).from(vocabEntries)
    const known = new Map(existing.map((row) => [`${row.wordKey}\0${row.partOfSpeech.toLowerCase()}`, row.id]))

    const groups = new Map<number, Array<{ unit: number; word: string; partOfSpeech: string; meaning: string; example: string }>>()
    for (const row of dedup.values()) {
      groups.set(row.unit, [...(groups.get(row.unit) ?? []), row])
    }

    let imported = 0
    let updated = 0
    let units = 0
    const unitCache = new Map<number, string>()

    const ensureUnitId = async (position: number) => {
      const cached = unitCache.get(position)
      if (cached) return cached
      const [found] = await this.db.select({ id: vocabUnits.id }).from(vocabUnits).where(and(eq(vocabUnits.setId, setId), eq(vocabUnits.position, position))).limit(1)
      if (found) {
        unitCache.set(position, found.id)
        return found.id
      }
      const [created] = await this.db.insert(vocabUnits).values({ setId, position }).returning({ id: vocabUnits.id })
      if (!created) throw new Error('Không tạo được unit.')
      units++
      unitCache.set(position, created.id)
      return created.id
    }

    for (const [position, rows] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
      const fresh: typeof rows = []
      for (const row of rows) {
        const key = `${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`
        const existingId = known.get(key)
        if (!existingId) {
          fresh.push(row)
          continue
        }
        updated++
        const patch: Partial<typeof vocabEntries.$inferInsert> = {
          word: row.word,
          meaning: row.meaning,
          updatedAt: new Date(),
        }
        if (row.example) patch.example = row.example
        await this.db.update(vocabEntries).set(patch).where(eq(vocabEntries.id, existingId))
      }
      if (fresh.length === 0) continue
      const unitId = await ensureUnitId(position)
      const [last] = await this.db.select({ n: sql<number>`coalesce(max(${vocabEntries.displayOrder}), 0)::int` }).from(vocabEntries).where(eq(vocabEntries.unitId, unitId))
      let order = last?.n ?? 0
      for (const row of fresh) {
        order++
        const [inserted] = await this.db
          .insert(vocabEntries)
          .values({
            setId,
            unitId,
            displayOrder: order,
            word: row.word,
            wordKey: row.word.toLowerCase(),
            partOfSpeech: row.partOfSpeech,
            meaning: row.meaning,
            example: row.example,
            createdBy: actor.id,
          })
          .returning({ id: vocabEntries.id })
        if (inserted) known.set(`${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`, inserted.id)
        imported++
      }
    }

    if (createdSet && imported === 0) await this.db.delete(vocabSets).where(eq(vocabSets.id, setId))
    await this.audit.log({
      action: 'VOCAB_IMPORTED',
      actorId: actor.id,
      entityType: 'vocab',
      metadata: { imported, updated, skipped, units, mode: input.mode, setId: createdSet && imported === 0 ? null : setId },
      ip: actor.ip,
    })
    return { imported, updated, skipped, units }
  }

  async importVocab(actor: Actor, raw: unknown, target: VocabImportTarget | null): Promise<VocabImportResult> {
    if (!Buffer.isBuffer(raw) || raw.length === 0) throw AppException.badRequest('Hãy chọn một file .xlsx.')
    if (raw.length > MAX_XLSX_BYTES) throw AppException.badRequest('File Excel quá lớn (tối đa 8MB).')
    let parsed: Awaited<ReturnType<typeof readVocabSheet>>
    try {
      parsed = await readVocabSheet(raw)
    } catch (error) {
      if (error instanceof VocabSheetError) throw AppException.badRequest(error.message)
      throw AppException.badRequest('Không đọc được file Excel. Hãy dùng định dạng .xlsx.')
    }
    if (parsed.structured) return this.importStructured(actor, parsed, target)
    if (!target) throw AppException.badRequest('Hãy chọn tạo bộ mới hoặc thêm unit, hoặc dùng file mẫu có dòng Bộ đề và Unit.')
    const setId = target.mode === 'new' ? await this.createVocabSet(actor, target.topic, target.title) : await this.requireVocabSet(target.setId)
    const existing = await this.db.select({ wordKey: vocabEntries.wordKey, partOfSpeech: vocabEntries.partOfSpeech }).from(vocabEntries)
    const known = new Set(existing.map((row) => `${row.wordKey}\0${row.partOfSpeech.toLowerCase()}`))
    let imported = 0
    let updated = 0
    let units = 0
    let position = await this.nextUnitPosition(setId)
    for (let start = 0; start < parsed.rows.length; start += VOCAB_UNIT_SIZE) {
      const chunk = parsed.rows.slice(start, start + VOCAB_UNIT_SIZE)
      const fresh = chunk.filter((row) => !known.has(`${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`))
      for (const row of chunk) {
        const key = `${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`
        if (!known.has(key)) continue
        updated++
        await this.db
          .update(vocabEntries)
          .set({ word: row.word, meaning: row.meaning, ...(row.example ? { example: row.example } : {}), updatedAt: new Date() })
          .where(and(eq(vocabEntries.wordKey, row.word.toLowerCase()), sql`lower(${vocabEntries.partOfSpeech}) = ${row.partOfSpeech.toLowerCase()}`))
      }
      if (fresh.length === 0) continue
      const [unit] = await this.db.insert(vocabUnits).values({ setId, position }).returning({ id: vocabUnits.id })
      if (!unit) throw new Error('Không tạo được unit.')
      position++
      units++
      for (const [index, row] of fresh.entries()) {
        const key = `${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`
        known.add(key)
        imported++
        await this.db.insert(vocabEntries).values({
          setId,
          unitId: unit.id,
          displayOrder: index + 1,
          word: row.word,
          wordKey: row.word.toLowerCase(),
          partOfSpeech: row.partOfSpeech,
          meaning: row.meaning,
          example: row.example,
          createdBy: actor.id,
        })
      }
    }
    if (units === 0 && target.mode === 'new') await this.db.delete(vocabSets).where(eq(vocabSets.id, setId))
    await this.audit.log({
      action: 'VOCAB_IMPORTED',
      actorId: actor.id,
      entityType: 'vocab',
      metadata: { imported, updated, skipped: parsed.skipped, units, mode: target.mode, setId: units === 0 && target.mode === 'new' ? null : setId },
      ip: actor.ip,
    })
    return { imported, updated, skipped: parsed.skipped, units }
  }

  private async importStructured(actor: Actor, parsed: VocabSheet, target: VocabImportTarget | null): Promise<VocabImportResult> {
    const title = (parsed.title?.trim() || (target?.mode === 'new' ? target.title : '')).slice(0, 120)
    let setId = target?.mode === 'unit' ? await this.requireVocabSet(target.setId) : null
    if (!setId) {
      if (title.length < 2) throw AppException.badRequest('File mẫu cần tên bộ ở ô cạnh nhãn Bộ đề.')
      const topic = (parsed.topic?.trim() || (target?.mode === 'new' ? target.topic : '') || 'Từ vựng').slice(0, 80)
      if (topic.length < 2) throw AppException.badRequest('Chủ đề cần ít nhất 2 ký tự.')
      setId = (await this.findVocabSet(topic, title)) ?? (await this.createVocabSet(actor, topic, title))
    }
    const createdSet = !(await this.db.select({ id: vocabUnits.id }).from(vocabUnits).where(eq(vocabUnits.setId, setId)).limit(1)).length
    const existing = await this.db.select({ wordKey: vocabEntries.wordKey, partOfSpeech: vocabEntries.partOfSpeech }).from(vocabEntries)
    const known = new Set(existing.map((row) => `${row.wordKey}\0${row.partOfSpeech.toLowerCase()}`))
    const groups = new Map<number, VocabSheet['rows']>()
    for (const row of parsed.rows) {
      const position = row.unit ?? 1
      groups.set(position, [...(groups.get(position) ?? []), row])
    }
    let imported = 0
    let updated = 0
    let units = 0
    for (const [position, rows] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
      const fresh = rows.filter((row) => !known.has(`${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`))
      for (const row of rows) {
        const key = `${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`
        if (!known.has(key)) continue
        updated++
        await this.db
          .update(vocabEntries)
          .set({ word: row.word, meaning: row.meaning, ...(row.example ? { example: row.example } : {}), updatedAt: new Date() })
          .where(and(eq(vocabEntries.wordKey, row.word.toLowerCase()), sql`lower(${vocabEntries.partOfSpeech}) = ${row.partOfSpeech.toLowerCase()}`))
      }
      if (fresh.length === 0) continue
      const [found] = await this.db.select({ id: vocabUnits.id }).from(vocabUnits).where(and(eq(vocabUnits.setId, setId), eq(vocabUnits.position, position))).limit(1)
      const [created] = found ? [found] : await this.db.insert(vocabUnits).values({ setId, position }).returning({ id: vocabUnits.id })
      if (!created) throw new Error('Không tạo được unit.')
      if (!found) units++
      const [last] = await this.db.select({ n: sql<number>`coalesce(max(${vocabEntries.displayOrder}), 0)::int` }).from(vocabEntries).where(eq(vocabEntries.unitId, created.id))
      let order = last?.n ?? 0
      for (const row of fresh) {
        known.add(`${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`)
        imported++
        order++
        await this.db.insert(vocabEntries).values({
          setId,
          unitId: created.id,
          displayOrder: order,
          word: row.word,
          wordKey: row.word.toLowerCase(),
          partOfSpeech: row.partOfSpeech,
          meaning: row.meaning,
          example: row.example,
          createdBy: actor.id,
        })
      }
    }
    if (createdSet && imported === 0) await this.db.delete(vocabSets).where(eq(vocabSets.id, setId))
    await this.audit.log({
      action: 'VOCAB_IMPORTED',
      actorId: actor.id,
      entityType: 'vocab',
      metadata: { imported, updated, skipped: parsed.skipped, units, mode: 'file', title },
      ip: actor.ip,
    })
    return { imported, updated, skipped: parsed.skipped, units }
  }

  private async findVocabSet(topic: string, title: string) {
    const [row] = await this.db
      .select({ id: vocabSets.id })
      .from(vocabSets)
      .where(and(eq(vocabSets.topicKey, topic.toLowerCase()), eq(vocabSets.titleKey, title.toLowerCase())))
      .limit(1)
    return row?.id ?? null
  }

  private async createVocabSet(actor: Actor, topic: string, title: string) {
    try {
      const [created] = await this.db
        .insert(vocabSets)
        .values({ topic, topicKey: topic.toLowerCase(), title, titleKey: title.toLowerCase(), createdBy: actor.id })
        .returning({ id: vocabSets.id })
      if (!created) throw new Error('Không tạo được bộ từ vựng.')
      return created.id
    } catch (error) {
      if (isUniqueViolation(error)) throw AppException.conflict('Đã có bộ từ với chủ đề và tên này. Hãy thêm unit vào bộ đó.')
      throw error
    }
  }

  private async requireVocabSet(setId: string) {
    const [set] = await this.db.select({ id: vocabSets.id }).from(vocabSets).where(eq(vocabSets.id, setId)).limit(1)
    if (!set) throw AppException.notFound('Không tìm thấy bộ từ này.')
    return set.id
  }

  private async nextUnitPosition(setId: string) {
    const [row] = await this.db.select({ n: sql<number>`coalesce(max(${vocabUnits.position}), 0)::int` }).from(vocabUnits).where(eq(vocabUnits.setId, setId))
    return (row?.n ?? 0) + 1
  }

  async unitDetail(userId: string, setId: string, unitRaw: string): Promise<VocabUnitDetailDto> {
    const loose = setId === UNASSIGNED_VOCAB_SET
    if (!loose && !z.uuid().safeParse(setId).success) throw AppException.badRequest('Mã bộ từ không hợp lệ.')
    const unit = Number(unitRaw)
    if (!Number.isInteger(unit) || unit < 1 || unit > 500) throw AppException.badRequest('Unit không hợp lệ.')
    const named = loose
      ? { topic: 'Chưa gắn bộ', title: 'Kho từ chung' }
      : (await this.db.select({ topic: vocabSets.topic, title: vocabSets.title }).from(vocabSets).where(eq(vocabSets.id, setId)).limit(1))[0]
    if (!named) throw AppException.notFound('Không tìm thấy bộ từ này.')

    const savedSet = new Set(
      (
        await this.db
          .select({ vocabEntryId: notebookEntries.vocabEntryId, wordKey: notebookEntries.wordKey, pos: notebookEntries.partOfSpeech })
          .from(notebookEntries)
          .where(eq(notebookEntries.userId, userId))
      ).flatMap((r) => [r.vocabEntryId ?? '', `${r.wordKey}\0${r.pos.toLowerCase()}`]),
    )

    type Row = { id: string; word: string; partOfSpeech: string; meaning: string; example: string; displayOrder: number }
    const result = (await this.db.execute(
      loose
        ? sql`
            with numbered as (
              select id, word, part_of_speech, meaning, example,
                ((row_number() over (order by word_key, id) - 1) / ${sql.raw(String(VOCAB_UNIT_SIZE))}) + 1 as unit,
                row_number() over (order by word_key, id) as display_order
              from vocab_entries
              where set_id is null
            )
            select id, word, part_of_speech as "partOfSpeech", meaning, example, display_order::int as "displayOrder"
            from numbered
            where unit = ${unit}
            order by word
          `
        : sql`
            select v.id, v.word, v.part_of_speech as "partOfSpeech", v.meaning, v.example, v.display_order::int as "displayOrder"
            from vocab_units u
            join vocab_entries v on v.unit_id = u.id
            where u.set_id = ${setId} and u.position = ${unit}
            order by v.display_order, v.word
          `,
    )) as unknown as { rows: Row[] }

    return {
      setId,
      topic: named.topic,
      title: named.title,
      unit,
      items: result.rows.map((r) => ({
        id: r.id,
        word: r.word,
        partOfSpeech: r.partOfSpeech,
        meaning: r.meaning,
        example: r.example ?? '',
        displayOrder: r.displayOrder,
        savedInNotebook: savedSet.has(r.id) || savedSet.has(`${r.word.toLowerCase()}\0${r.partOfSpeech.toLowerCase()}`),
      })),
    }
  }

  async createVocabEntry(actor: Actor, setId: string, body: unknown) {
    await this.requireVocabSet(setId)
    const input = parse(createVocabEntrySchema, body)
    let [unitRow] = await this.db.select({ id: vocabUnits.id }).from(vocabUnits).where(and(eq(vocabUnits.setId, setId), eq(vocabUnits.position, input.unit))).limit(1)
    if (!unitRow) {
      ;[unitRow] = await this.db.insert(vocabUnits).values({ setId, position: input.unit }).returning({ id: vocabUnits.id })
    }
    const [last] = await this.db.select({ n: sql<number>`coalesce(max(${vocabEntries.displayOrder}), 0)::int` }).from(vocabEntries).where(eq(vocabEntries.unitId, unitRow!.id))
    try {
      const [created] = await this.db
        .insert(vocabEntries)
        .values({
          setId,
          unitId: unitRow!.id,
          displayOrder: (last?.n ?? 0) + 1,
          word: input.word,
          wordKey: input.word.toLowerCase(),
          partOfSpeech: input.partOfSpeech,
          meaning: input.meaning,
          example: input.example?.trim() ?? '',
          createdBy: actor.id,
        })
        .returning()
      await this.audit.log({ action: 'VOCAB_CREATED', actorId: actor.id, entityType: 'vocab', entityId: created!.id, ip: actor.ip })
      return created!
    } catch (error) {
      if (isUniqueViolation(error)) throw AppException.conflict('Từ và loại từ này đã tồn tại trong kho từ.')
      throw error
    }
  }

  async updateVocab(actor: Actor, id: string, body: unknown) {
    const input = parse(updateVocabEntrySchema, body)
    const [current] = await this.db.select().from(vocabEntries).where(eq(vocabEntries.id, id)).limit(1)
    if (!current) throw AppException.notFound('Không tìm thấy từ này.')
    let targetUnitId = current.unitId
    if (input.unit !== undefined && current.setId) {
      const [foundUnit] = await this.db
        .select({ id: vocabUnits.id })
        .from(vocabUnits)
        .where(and(eq(vocabUnits.setId, current.setId), eq(vocabUnits.position, input.unit)))
        .limit(1)
      if (foundUnit) {
        targetUnitId = foundUnit.id
      } else {
        const [createdUnit] = await this.db.insert(vocabUnits).values({ setId: current.setId, position: input.unit }).returning({ id: vocabUnits.id })
        targetUnitId = createdUnit!.id
      }
    }
    try {
      const [updated] = await this.db
        .update(vocabEntries)
        .set({
          word: input.word,
          wordKey: input.word.toLowerCase(),
          partOfSpeech: input.partOfSpeech,
          meaning: input.meaning,
          example: input.example?.trim() ?? '',
          unitId: targetUnitId,
          updatedAt: new Date(),
        })
        .where(eq(vocabEntries.id, id))
        .returning()
      if (current.unitId && targetUnitId !== current.unitId) {
        const [left] = await this.db.select({ n: sql<number>`count(*)::int` }).from(vocabEntries).where(eq(vocabEntries.unitId, current.unitId))
        if ((left?.n ?? 0) === 0) await this.db.delete(vocabUnits).where(eq(vocabUnits.id, current.unitId))
      }
      await this.audit.log({ action: 'VOCAB_UPDATED', actorId: actor.id, entityType: 'vocab', entityId: id, ip: actor.ip })
      return updated!
    } catch (error) {
      if (isUniqueViolation(error)) throw AppException.conflict('Đã có từ trùng tên và loại từ trong kho.')
      throw error
    }
  }

  async deleteVocab(actor: Actor, id: string) {
    const [row] = await this.db.delete(vocabEntries).where(eq(vocabEntries.id, id)).returning({ id: vocabEntries.id, unitId: vocabEntries.unitId })
    if (!row) throw AppException.notFound('Không tìm thấy từ này.')
    if (row.unitId) {
      const [left] = await this.db.select({ n: sql<number>`count(*)::int` }).from(vocabEntries).where(eq(vocabEntries.unitId, row.unitId))
      if ((left?.n ?? 0) === 0) await this.db.delete(vocabUnits).where(eq(vocabUnits.id, row.unitId))
    }
    await this.audit.log({ action: 'VOCAB_DELETED', actorId: actor.id, entityType: 'vocab', entityId: id, ip: actor.ip })
    return { ok: true as const }
  }

  async importNotebook(userId: string, raw: unknown): Promise<NotebookImportResult> {
    if (!Buffer.isBuffer(raw) || raw.length === 0) throw AppException.badRequest('Hãy chọn một file .xlsx.')
    if (raw.length > MAX_XLSX_BYTES) throw AppException.badRequest('File Excel quá lớn (tối đa 8MB).')
    let parsed: Awaited<ReturnType<typeof readVocabSheet>>
    try {
      parsed = await readVocabSheet(raw)
    } catch (error) {
      if (error instanceof VocabSheetError) throw AppException.badRequest(error.message)
      throw AppException.badRequest('Không đọc được file Excel. Hãy dùng định dạng .xlsx.')
    }
    let added = 0
    let updated = 0
    let skipped = parsed.skipped
    for (const row of parsed.rows) {
      const word = notebookPhrase(row.word)
      if (!word) {
        skipped++
        continue
      }
      const topic = (row.topic || parsed.topic || '').trim().slice(0, 80)
      const inserted = await this.insertNotebook(userId, word, row.partOfSpeech, row.meaning, row.example, topic, row.unit, 'default', 'MANUAL', null)
      if (inserted) {
        added++
        continue
      }
      await this.db
        .update(notebookEntries)
        .set({
          word,
          meaning: row.meaning,
          ...(row.example ? { example: row.example } : {}),
          ...(topic ? { topic } : {}),
          ...(row.unit ? { unit: row.unit } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(notebookEntries.userId, userId), eq(notebookEntries.wordKey, word.toLowerCase()), eq(notebookEntries.partOfSpeech, row.partOfSpeech)))
      updated++
    }
    if (added === 0 && updated === 0) throw AppException.badRequest('Không có từ hợp lệ để thêm vào sổ tay. Cần từ tiếng Anh, loại từ và nghĩa.')
    return { added, updated, skipped }
  }

  async listNotebook(userId: string): Promise<NotebookListDto> {
    const items = await this.notebookRows(userId)
    return {
      total: items.length,
      dueCount: items.filter((item) => item.due).length,
      missingMeaning: items.filter((item) => !item.meaning).length,
      items,
    }
  }

  async saveNotebook(userId: string, body: unknown): Promise<SaveNotebookResult> {
    const input = parse(saveNotebookSchema, body)
    if (input.vocabEntryId) {
      const [vocab] = await this.db
        .select({
          id: vocabEntries.id,
          word: vocabEntries.word,
          partOfSpeech: vocabEntries.partOfSpeech,
          meaning: vocabEntries.meaning,
          example: vocabEntries.example,
          topic: vocabSets.topic,
          unitPos: vocabUnits.position,
        })
        .from(vocabEntries)
        .leftJoin(vocabSets, eq(vocabEntries.setId, vocabSets.id))
        .leftJoin(vocabUnits, eq(vocabEntries.unitId, vocabUnits.id))
        .where(eq(vocabEntries.id, input.vocabEntryId))
        .limit(1)
      if (!vocab) throw AppException.notFound('Không tìm thấy từ trong kho.')
      const inserted = await this.insertNotebook(
        userId,
        vocab.word,
        vocab.partOfSpeech,
        vocab.meaning,
        vocab.example ?? '',
        (input.topic ?? vocab.topic ?? '').trim(),
        input.unit !== undefined ? input.unit : vocab.unitPos ?? null,
        input.color ?? 'default',
        'CATALOG',
        vocab.id,
      )
      const entries = await this.notebookRows(userId, vocab.word.toLowerCase())
      return { word: vocab.word, alreadySaved: !inserted, entries }
    }
    const word = notebookPhrase(input.word ?? '')
    if (!word) throw AppException.badRequest('Chỉ thêm được từ hoặc cụm từ tiếng Anh.')
    if (input.manual) {
      const inserted = await this.insertNotebook(
        userId,
        word,
        input.partOfSpeech ?? '',
        input.meaning ?? '',
        input.example ?? '',
        (input.topic ?? '').trim(),
        input.unit ?? null,
        input.color ?? 'default',
        'MANUAL',
        null,
      )
      const entries = await this.notebookRows(userId, word.toLowerCase())
      return { word, alreadySaved: !inserted, entries }
    }
    if (word.includes(' ')) {
      const inserted = await this.insertNotebook(userId, word, '', '', input.example ?? '', (input.topic ?? '').trim(), input.unit ?? null, input.color ?? 'default', 'EXAM', null)
      const entries = await this.notebookRows(userId, word.toLowerCase())
      return { word, alreadySaved: !inserted, entries }
    }
    const matches = await this.db
      .select({
        id: vocabEntries.id,
        word: vocabEntries.word,
        partOfSpeech: vocabEntries.partOfSpeech,
        meaning: vocabEntries.meaning,
        example: vocabEntries.example,
        topic: vocabSets.topic,
        unitPos: vocabUnits.position,
      })
      .from(vocabEntries)
      .leftJoin(vocabSets, eq(vocabEntries.setId, vocabSets.id))
      .leftJoin(vocabUnits, eq(vocabEntries.unitId, vocabUnits.id))
      .where(eq(vocabEntries.wordKey, word.toLowerCase()))
    if (matches.length === 0) {
      const inserted = await this.insertNotebook(userId, word, '', '', input.example ?? '', (input.topic ?? '').trim(), input.unit ?? null, input.color ?? 'default', 'EXAM', null)
      const entries = await this.notebookRows(userId, word.toLowerCase())
      return { word, alreadySaved: !inserted, entries }
    }
    let added = 0
    for (const vocab of matches) {
      if (
        await this.insertNotebook(
          userId,
          vocab.word,
          vocab.partOfSpeech,
          vocab.meaning,
          vocab.example ?? '',
          vocab.topic ?? '',
          vocab.unitPos ?? null,
          input.color ?? 'default',
          'EXAM',
          vocab.id,
        )
      ) {
        added++
      }
    }
    const entries = await this.notebookRows(userId, word.toLowerCase())
    return { word, alreadySaved: added === 0, entries }
  }

  async batchSaveNotebook(userId: string, body: unknown): Promise<BatchSaveNotebookResult> {
    const input = parse(batchSaveNotebookSchema, body)
    const rows = await this.db
      .select({
        id: vocabEntries.id,
        word: vocabEntries.word,
        partOfSpeech: vocabEntries.partOfSpeech,
        meaning: vocabEntries.meaning,
        example: vocabEntries.example,
        topic: vocabSets.topic,
        unitPos: vocabUnits.position,
      })
      .from(vocabEntries)
      .leftJoin(vocabSets, eq(vocabEntries.setId, vocabSets.id))
      .leftJoin(vocabUnits, eq(vocabEntries.unitId, vocabUnits.id))
      .where(inArray(vocabEntries.id, input.vocabEntryIds))
    let added = 0
    let alreadySaved = 0
    for (const vocab of rows) {
      const ok = await this.insertNotebook(
        userId,
        vocab.word,
        vocab.partOfSpeech,
        vocab.meaning,
        vocab.example ?? '',
        vocab.topic ?? '',
        vocab.unitPos ?? null,
        'default',
        'CATALOG',
        vocab.id,
      )
      if (ok) added++
      else alreadySaved++
    }
    return { added, alreadySaved }
  }

  async updateNotebook(userId: string, id: string, body: unknown): Promise<NotebookEntryDto> {
    const input = parse(updateNotebookSchema, body)
    const patch: Partial<typeof notebookEntries.$inferInsert> = { updatedAt: new Date() }
    if (input.word !== undefined) {
      const cleaned = notebookPhrase(input.word)
      if (!cleaned) throw AppException.badRequest('Chỉ lưu được từ hoặc cụm từ tiếng Anh.')
      patch.word = cleaned
      patch.wordKey = cleaned.toLowerCase()
    }
    if (input.partOfSpeech !== undefined) patch.partOfSpeech = input.partOfSpeech
    if (input.meaning !== undefined) patch.meaning = input.meaning
    if (input.example !== undefined) patch.example = input.example
    if (input.topic !== undefined) patch.topic = input.topic
    if (input.unit !== undefined) patch.unit = input.unit
    if (input.color !== undefined) patch.color = input.color
    try {
      const [row] = await this.db
        .update(notebookEntries)
        .set(patch)
        .where(and(eq(notebookEntries.id, id), eq(notebookEntries.userId, userId)))
        .returning({ id: notebookEntries.id })
      if (!row) throw AppException.notFound('Không tìm thấy từ trong sổ tay.')
    } catch (error) {
      if (error instanceof AppException) throw error
      if (!isUniqueViolation(error)) throw error
      throw AppException.badRequest('Từ này đã có trong sổ tay với loại từ đó.')
    }
    const found = (await this.notebookRows(userId)).find((item) => item.id === id)
    if (!found) throw AppException.notFound('Không tìm thấy từ trong sổ tay.')
    return found
  }

  async listReadingMarks(userId: string, examId: string): Promise<ReadingMarkDto[]> {
    if (!examId) return []
    const owns = await this.ownsExam(userId, examId)
    if (!owns) return []
    const rows = await this.db
      .select()
      .from(readingMarks)
      .where(and(eq(readingMarks.userId, userId), eq(readingMarks.examId, examId)))
      .orderBy(asc(readingMarks.startOffset))
    return rows.map(markDto)
  }

  async saveReadingMark(userId: string, body: unknown): Promise<ReadingMarkDto> {
    const input = parse(saveReadingMarkSchema, body)
    if (!(await this.ownsExam(userId, input.examId))) throw AppException.forbidden('Chỉ lưu được tô màu và ghi chú trên bài của bạn.')
    const passageLabel = input.passageLabel ?? ''
    const optionKey = input.optionKey ?? ''
    const note = input.note?.trim() ?? ''
    const color = input.color ?? null
    const [row] = await this.db
      .insert(readingMarks)
      .values({
        userId,
        examId: input.examId,
        targetKind: input.targetKind,
        targetId: input.targetId,
        passageLabel,
        optionKey,
        startOffset: input.start,
        endOffset: input.end,
        quote: input.quote,
        color,
        note,
      })
      .onConflictDoUpdate({
        target: [readingMarks.userId, readingMarks.examId, readingMarks.targetKind, readingMarks.targetId, readingMarks.passageLabel, readingMarks.optionKey, readingMarks.startOffset, readingMarks.endOffset],
        set: { quote: input.quote, color, note, updatedAt: new Date() },
      })
      .returning()
    return markDto(row)
  }

  async deleteReadingMark(userId: string, id: string) {
    const [row] = await this.db
      .delete(readingMarks)
      .where(and(eq(readingMarks.id, id), eq(readingMarks.userId, userId)))
      .returning({ id: readingMarks.id })
    if (!row) throw AppException.notFound('Không tìm thấy phần tô màu này.')
    return { ok: true as const }
  }

  async deleteNotebook(userId: string, id: string) {
    const [row] = await this.db
      .delete(notebookEntries)
      .where(and(eq(notebookEntries.id, id), eq(notebookEntries.userId, userId)))
      .returning({ id: notebookEntries.id })
    if (!row) throw AppException.notFound('Không tìm thấy từ trong sổ tay.')
    return { ok: true as const }
  }

  async vocabCourse(userId: string): Promise<VocabCourseDto> {
    type UnitRow = { set_id: string; unit: number; word_count: number; learned_count: number }
    const unitResult = (await this.db.execute(sql`
      select u.set_id::text as set_id, u.position::int as unit, count(v.id)::int as word_count, count(r.id)::int as learned_count
      from vocab_units u
      join vocab_entries v on v.unit_id = u.id
      left join card_reviews r on r.vocab_entry_id = v.id and r.user_id = ${userId}
      group by u.set_id, u.position
      union all
      select ${UNASSIGNED_VOCAB_SET} as set_id, n.unit::int as unit, count(*)::int as word_count, count(r.id)::int as learned_count
      from (
        select id, ((row_number() over (order by word_key, id) - 1) / ${sql.raw(String(VOCAB_UNIT_SIZE))}) + 1 as unit
        from vocab_entries
        where set_id is null
      ) n
      left join card_reviews r on r.vocab_entry_id = n.id and r.user_id = ${userId}
      group by n.unit
      order by unit
    `)) as unknown as { rows: UnitRow[] }

    const named = await this.db.select({ id: vocabSets.id, topic: vocabSets.topic, title: vocabSets.title }).from(vocabSets)
    const byId = new Map<string, VocabSetCardDto>()
    for (const set of named) byId.set(set.id, { ...set, wordCount: 0, learnedCount: 0, units: [] })
    for (const row of unitResult.rows) {
      if (row.set_id === UNASSIGNED_VOCAB_SET && !byId.has(UNASSIGNED_VOCAB_SET)) {
        byId.set(UNASSIGNED_VOCAB_SET, { id: UNASSIGNED_VOCAB_SET, topic: 'Chưa gắn bộ', title: 'Kho từ chung', wordCount: 0, learnedCount: 0, units: [] })
      }
      const set = byId.get(row.set_id)
      if (!set) continue
      const wordCount = Number(row.word_count)
      const learnedCount = Number(row.learned_count)
      set.units.push({ index: Number(row.unit), wordCount, learnedCount })
      set.wordCount += wordCount
      set.learnedCount += learnedCount
    }
    const sets = [...byId.values()].filter((set) => set.wordCount > 0).sort((a, b) => a.title.localeCompare(b.title, 'vi'))
    return { sets }
  }

  async flashcards(
    userId: string,
    deck: string,
    setId?: string,
    unit?: string,
    topic?: string,
    color?: string,
  ): Promise<FlashcardDeckDto> {
    if (deck === 'notebook') return this.notebookDeck(userId, topic, unit, color)
    if (setId || unit) return this.unitDeck(userId, setId ?? '', unit ?? '')
    return this.catalogDeck(userId)
  }

  async gameStatus(userId: string, now = new Date()): Promise<VocabGameStatusDto> {
    const day = localDay(now)
    const [sumRow] = await this.db
      .select({ xp: sql<number>`coalesce(sum(${vocabGameLogs.xpAwarded}), 0)::int` })
      .from(vocabGameLogs)
      .where(and(eq(vocabGameLogs.userId, userId), eq(vocabGameLogs.playedDay, day)))
    const recentRows = await this.db
      .select()
      .from(vocabGameLogs)
      .where(eq(vocabGameLogs.userId, userId))
      .orderBy(desc(vocabGameLogs.playedAt))
      .limit(10)
    return {
      todayGameXp: sumRow?.xp ?? 0,
      dailyCap: VOCAB_GAME_DAILY_XP_CAP,
      recent: recentRows.map((r) => ({
        id: r.id,
        gameKind: r.gameKind as VocabGameKind,
        deckLabel: r.deckLabel,
        score: r.score,
        totalItems: r.totalItems,
        xpAwarded: r.xpAwarded,
        playedAt: r.playedAt.toISOString(),
      })),
    }
  }

  async completeGame(userId: string, body: unknown, now = new Date()): Promise<CompleteVocabGameResultDto> {
    const input = parse(completeVocabGameSchema, body)
    let reviewedCount = 0
    for (const card of input.reviewedCards) {
      if (card.kind === 'CATALOG') {
        const [vocab] = await this.db.select({ id: vocabEntries.id }).from(vocabEntries).where(eq(vocabEntries.id, card.id)).limit(1)
        if (!vocab) continue
        await this.writeReview(userId, { vocabEntryId: card.id }, card.result)
        reviewedCount++
      } else {
        const [note] = await this.db
          .select({ id: notebookEntries.id, meaning: notebookEntries.meaning, partOfSpeech: notebookEntries.partOfSpeech })
          .from(notebookEntries)
          .where(and(eq(notebookEntries.id, card.id), eq(notebookEntries.userId, userId)))
          .limit(1)
        if (!note || !note.meaning || !note.partOfSpeech) continue
        await this.writeReview(userId, { notebookEntryId: card.id }, card.result)
        reviewedCount++
      }
    }

    const day = localDay(now)
    const [sumRow] = await this.db
      .select({ xp: sql<number>`coalesce(sum(${vocabGameLogs.xpAwarded}), 0)::int` })
      .from(vocabGameLogs)
      .where(and(eq(vocabGameLogs.userId, userId), eq(vocabGameLogs.playedDay, day)))
    const usedToday = sumRow?.xp ?? 0
    const rawXp = input.score > 0 ? Math.min(15, Math.max(1, Math.ceil(input.score / 2))) : 0
    const remaining = Math.max(0, VOCAB_GAME_DAILY_XP_CAP - usedToday)
    const xpAwarded = Math.min(rawXp, remaining)

    await this.db.insert(vocabGameLogs).values({
      userId,
      gameKind: input.gameKind,
      deckLabel: input.deckLabel,
      score: input.score,
      totalItems: input.totalItems,
      xpAwarded,
      playedDay: day,
      playedAt: now,
    })

    return {
      xpAwarded,
      todayGameXp: usedToday + xpAwarded,
      dailyCap: VOCAB_GAME_DAILY_XP_CAP,
      reviewedCount,
    }
  }

  async review(userId: string, body: unknown) {
    const input = parse(reviewCardSchema, body)
    if (input.kind === 'CATALOG') {
      const [vocab] = await this.db.select({ id: vocabEntries.id }).from(vocabEntries).where(eq(vocabEntries.id, input.id)).limit(1)
      if (!vocab) throw AppException.notFound('Không tìm thấy thẻ từ vựng.')
      await this.writeReview(userId, { vocabEntryId: input.id }, input.result)
    } else {
      const [note] = await this.db
        .select({ id: notebookEntries.id, meaning: notebookEntries.meaning, partOfSpeech: notebookEntries.partOfSpeech })
        .from(notebookEntries)
        .where(and(eq(notebookEntries.id, input.id), eq(notebookEntries.userId, userId)))
        .limit(1)
      if (!note) throw AppException.notFound('Không tìm thấy thẻ trong sổ tay.')
      if (!note.meaning || !note.partOfSpeech) throw AppException.badRequest('Hãy điền loại từ và nghĩa trước khi ôn thẻ này.')
      await this.writeReview(userId, { notebookEntryId: input.id }, input.result)
    }
    return { ok: true as const }
  }

  async listGrammar(userId: string): Promise<GrammarLessonDto[]> {
    const lessons = await this.lessonRows()
    const done = new Set(
      (await this.db.select({ lessonId: grammarProgress.lessonId }).from(grammarProgress).where(eq(grammarProgress.userId, userId))).map((row) => row.lessonId),
    )
    return lessons.map((lesson) => toLesson(lesson, done.has(lesson.id)))
  }

  async getGrammar(userId: string, id: string): Promise<GrammarLessonDto> {
    const lesson = await this.lessonRow(id)
    if (!lesson) throw AppException.notFound('Không tìm thấy chuyên đề.')
    const [progress] = await this.db
      .select({ lessonId: grammarProgress.lessonId })
      .from(grammarProgress)
      .where(and(eq(grammarProgress.userId, userId), eq(grammarProgress.lessonId, id)))
      .limit(1)
    return toLesson(lesson, Boolean(progress))
  }

  async setGrammarPdf(actor: Actor, id: string, raw: unknown, filename: string): Promise<GrammarLessonDto> {
    if (!(await this.lessonRow(id))) throw AppException.notFound('Không tìm thấy chuyên đề.')
    const body = Buffer.isBuffer(raw) ? raw : null
    if (!body || body.length === 0) throw AppException.badRequest('Thiếu file PDF.')
    if (body.length > MAX_PDF_BYTES) throw AppException.badRequest('File PDF quá lớn (tối đa 15MB).')
    const name = pdfFilename(filename)
    if (!name || !body.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw AppException.badRequest('Chỉ nhận file PDF.')
    await this.db
      .insert(grammarLessonFiles)
      .values({ lessonId: id, filename: name, pdfBytes: body, sizeBytes: body.length })
      .onConflictDoUpdate({
        target: grammarLessonFiles.lessonId,
        set: { filename: name, pdfBytes: body, sizeBytes: body.length, createdAt: new Date() },
      })
    await this.audit.log({ action: 'GRAMMAR_PDF_SET', actorId: actor.id, entityType: 'grammar', entityId: id, metadata: { filename: name, sizeBytes: body.length }, ip: actor.ip })
    return this.getGrammar(actor.id, id)
  }

  async clearGrammarPdf(actor: Actor, id: string) {
    if (!(await this.lessonRow(id))) throw AppException.notFound('Không tìm thấy chuyên đề.')
    const [row] = await this.db.delete(grammarLessonFiles).where(eq(grammarLessonFiles.lessonId, id)).returning({ lessonId: grammarLessonFiles.lessonId })
    if (!row) throw AppException.notFound('Chuyên đề này chưa có file PDF.')
    await this.audit.log({ action: 'GRAMMAR_PDF_CLEARED', actorId: actor.id, entityType: 'grammar', entityId: id, ip: actor.ip })
    return { ok: true as const }
  }

  async readGrammarPdf(id: string) {
    const [row] = await this.db
      .select({ filename: grammarLessonFiles.filename, pdfBytes: grammarLessonFiles.pdfBytes })
      .from(grammarLessonFiles)
      .where(eq(grammarLessonFiles.lessonId, id))
      .limit(1)
    if (!row) throw AppException.notFound('Chuyên đề này chưa có file PDF.')
    return { filename: row.filename, bytes: row.pdfBytes }
  }

  async createGrammar(actor: Actor, body: unknown): Promise<GrammarLessonDto> {
    const input = parse(grammarLessonSchema, body)
    const [lesson] = await this.db
      .insert(grammarLessons)
      .values({ ...input, displayOrder: input.displayOrder ?? 0 })
      .returning()
    await this.audit.log({ action: 'GRAMMAR_CREATED', actorId: actor.id, entityType: 'grammar', entityId: lesson!.id, ip: actor.ip })
    return toLesson({ ...lesson!, filename: null, sizeBytes: null }, false)
  }

  async updateGrammar(actor: Actor, id: string, body: unknown): Promise<GrammarLessonDto> {
    const input = parse(grammarLessonSchema, body)
    const [lesson] = await this.db
      .update(grammarLessons)
      .set({ ...input, displayOrder: input.displayOrder ?? 0, updatedAt: new Date() })
      .where(eq(grammarLessons.id, id))
      .returning()
    if (!lesson) throw AppException.notFound('Không tìm thấy chuyên đề.')
    await this.audit.log({ action: 'GRAMMAR_UPDATED', actorId: actor.id, entityType: 'grammar', entityId: id, ip: actor.ip })
    return this.getGrammar(actor.id, id)
  }

  async deleteGrammar(actor: Actor, id: string) {
    const [row] = await this.db.delete(grammarLessons).where(eq(grammarLessons.id, id)).returning({ id: grammarLessons.id })
    if (!row) throw AppException.notFound('Không tìm thấy chuyên đề.')
    await this.audit.log({ action: 'GRAMMAR_DELETED', actorId: actor.id, entityType: 'grammar', entityId: id, ip: actor.ip })
    return { ok: true as const }
  }

  async setGrammarProgress(userId: string, id: string, body: unknown) {
    const input = parse(grammarProgressSchema, body)
    const [lesson] = await this.db.select({ id: grammarLessons.id }).from(grammarLessons).where(eq(grammarLessons.id, id)).limit(1)
    if (!lesson) throw AppException.notFound('Không tìm thấy chuyên đề.')
    if (input.completed) {
      await this.db.insert(grammarProgress).values({ userId, lessonId: id }).onConflictDoNothing()
    } else {
      await this.db.delete(grammarProgress).where(and(eq(grammarProgress.userId, userId), eq(grammarProgress.lessonId, id)))
    }
    return this.getGrammar(userId, id)
  }

  private async catalogDeck(userId: string): Promise<FlashcardDeckDto> {
    const savedSet = new Set(
      (
        await this.db
          .select({ vocabEntryId: notebookEntries.vocabEntryId, wordKey: notebookEntries.wordKey, pos: notebookEntries.partOfSpeech })
          .from(notebookEntries)
          .where(eq(notebookEntries.userId, userId))
      ).flatMap((r) => [r.vocabEntryId ?? '', `${r.wordKey}\0${r.pos.toLowerCase()}`]),
    )
    const due = await this.db
      .select({ entry: vocabEntries })
      .from(vocabEntries)
      .innerJoin(cardReviews, and(eq(cardReviews.vocabEntryId, vocabEntries.id), eq(cardReviews.userId, userId)))
      .where(lte(cardReviews.dueAt, new Date()))
      .orderBy(asc(cardReviews.dueAt))
      .limit(20)
    const fresh =
      due.length >= 20
        ? []
        : await this.db
            .select({ entry: vocabEntries })
            .from(vocabEntries)
            .leftJoin(cardReviews, and(eq(cardReviews.vocabEntryId, vocabEntries.id), eq(cardReviews.userId, userId)))
            .where(isNull(cardReviews.id))
            .orderBy(asc(vocabEntries.word))
            .limit(20 - due.length)
    return {
      deck: 'catalog',
      title: 'Kho từ',
      dueCount: await this.catalogCounts(userId),
      newCount: await this.catalogNewCount(userId),
      cards: [...due.map((row) => row.entry), ...fresh.map((row) => row.entry)].map((entry) =>
        toCard('CATALOG', entry, savedSet.has(entry.id) || savedSet.has(`${entry.wordKey}\0${entry.partOfSpeech.toLowerCase()}`)),
      ),
    }
  }

  private async unitDeck(userId: string, setId: string, unitRaw: string): Promise<FlashcardDeckDto> {
    const loose = setId === UNASSIGNED_VOCAB_SET
    if (!loose && !z.uuid().safeParse(setId).success) throw AppException.badRequest('Mã bộ từ không hợp lệ.')
    const unit = Number(unitRaw)
    if (!Number.isInteger(unit) || unit < 1 || unit > 500) throw AppException.badRequest('Unit không hợp lệ.')
    const named = loose
      ? { topic: 'Chưa gắn bộ', title: 'Kho từ chung' }
      : (await this.db.select({ topic: vocabSets.topic, title: vocabSets.title }).from(vocabSets).where(eq(vocabSets.id, setId)).limit(1))[0]
    if (!named) throw AppException.notFound('Không tìm thấy bộ từ này.')
    const savedSet = new Set(
      (
        await this.db
          .select({ vocabEntryId: notebookEntries.vocabEntryId, wordKey: notebookEntries.wordKey, pos: notebookEntries.partOfSpeech })
          .from(notebookEntries)
          .where(eq(notebookEntries.userId, userId))
      ).flatMap((r) => [r.vocabEntryId ?? '', `${r.wordKey}\0${r.pos.toLowerCase()}`]),
    )
    type CardRow = { id: string; word: string; partOfSpeech: string; meaning: string; example: string; due_at: Date | string | null }
    const result = (await this.db.execute(
      loose
        ? sql`
            with numbered as (
              select id, word, part_of_speech, meaning, example, 0 as display_order,
                ((row_number() over (order by word_key, id) - 1) / ${sql.raw(String(VOCAB_UNIT_SIZE))}) + 1 as unit
              from vocab_entries
              where set_id is null
            )
            select n.id, n.word, n.part_of_speech as "partOfSpeech", n.meaning, n.example, r.due_at
            from numbered n
            left join card_reviews r on r.vocab_entry_id = n.id and r.user_id = ${userId}
            where n.unit = ${unit}
            order by (r.id is null) desc, n.word
          `
        : sql`
            select v.id, v.word, v.part_of_speech as "partOfSpeech", v.meaning, v.example, r.due_at
            from vocab_units u
            join vocab_entries v on v.unit_id = u.id
            left join card_reviews r on r.vocab_entry_id = v.id and r.user_id = ${userId}
            where u.set_id = ${setId} and u.position = ${unit}
            order by (r.id is null) desc, v.display_order, v.word
          `,
    )) as unknown as { rows: CardRow[] }
    if (result.rows.length === 0) throw AppException.notFound('Unit này không có từ.')
    const now = Date.now()
    const dueCount = result.rows.filter((row) => row.due_at != null && new Date(row.due_at).getTime() <= now).length
    const newCount = result.rows.filter((row) => row.due_at == null).length
    return {
      deck: 'catalog',
      title: `${named.title} · Unit ${unit}`,
      dueCount,
      newCount,
      cards: result.rows.map((row) => ({
        ...toCard('CATALOG', row, savedSet.has(row.id) || savedSet.has(`${row.word.toLowerCase()}\0${row.partOfSpeech.toLowerCase()}`)),
        topic: named.topic,
        unit,
      })),
    }
  }

  private async notebookDeck(userId: string, topic?: string, unitRaw?: string, color?: string): Promise<FlashcardDeckDto> {
    const conditions = [eq(notebookEntries.userId, userId), sql`${notebookEntries.meaning} <> ''`, sql`${notebookEntries.partOfSpeech} <> ''`]
    if (topic && topic.trim()) conditions.push(eq(notebookEntries.topic, topic.trim()))
    const unitNum = unitRaw ? Number(unitRaw) : NaN
    if (Number.isInteger(unitNum) && unitNum > 0) conditions.push(eq(notebookEntries.unit, unitNum))
    if (color && COLOR_SET.has(color)) conditions.push(eq(notebookEntries.color, color))
    const ready = and(...conditions)
    const due = await this.db
      .select({ entry: notebookEntries })
      .from(notebookEntries)
      .innerJoin(cardReviews, and(eq(cardReviews.notebookEntryId, notebookEntries.id), eq(cardReviews.userId, userId)))
      .where(and(ready, lte(cardReviews.dueAt, new Date())))
      .orderBy(asc(cardReviews.dueAt))
      .limit(40)
    const fresh =
      due.length >= 40
        ? []
        : await this.db
            .select({ entry: notebookEntries })
            .from(notebookEntries)
            .leftJoin(cardReviews, and(eq(cardReviews.notebookEntryId, notebookEntries.id), eq(cardReviews.userId, userId)))
            .where(and(ready, isNull(cardReviews.id)))
            .orderBy(asc(notebookEntries.word))
            .limit(40 - due.length)
    const summary = await this.notebookSummary(userId)
    return {
      deck: 'notebook',
      title: topic?.trim() ? `Sổ tay · ${topic.trim()}` : 'Sổ tay',
      dueCount: summary.dueCount,
      newCount: summary.newCount,
      cards: [...due.map((row) => toCard('NOTEBOOK', row.entry)), ...fresh.map((row) => toCard('NOTEBOOK', row.entry))],
    }
  }

  private async writeReview(userId: string, target: { vocabEntryId: string } | { notebookEntryId: string }, result: 'AGAIN' | 'GOOD') {
    const where =
      'vocabEntryId' in target
        ? and(eq(cardReviews.userId, userId), eq(cardReviews.vocabEntryId, target.vocabEntryId))
        : and(eq(cardReviews.userId, userId), eq(cardReviews.notebookEntryId, target.notebookEntryId))
    const [current] = await this.db
      .select({ intervalDays: cardReviews.intervalDays, repetitions: cardReviews.repetitions, id: cardReviews.id })
      .from(cardReviews)
      .where(where)
      .limit(1)
    const next = schedule(current, result)
    if (current) {
      await this.db.update(cardReviews).set({ ...next, updatedAt: new Date() }).where(eq(cardReviews.id, current.id))
      return
    }
    await this.db.insert(cardReviews).values({ userId, ...target, ...next })
  }

  private async ownsExam(userId: string, examId: string) {
    const [row] = await this.db
      .select({ id: attempts.id })
      .from(attempts)
      .where(and(eq(attempts.userId, userId), eq(attempts.examId, examId)))
      .limit(1)
    return Boolean(row)
  }

  private async insertNotebook(
    userId: string,
    word: string,
    partOfSpeech: string,
    meaning: string,
    example: string,
    topic: string,
    unit: number | null,
    color: NotebookCardColor,
    source: 'CATALOG' | 'EXAM' | 'MANUAL',
    vocabEntryId: string | null,
  ) {
    const inserted = await this.db
      .insert(notebookEntries)
      .values({ userId, word, wordKey: word.toLowerCase(), partOfSpeech, meaning, example, topic, unit, color, source, vocabEntryId })
      .onConflictDoNothing()
      .returning({ id: notebookEntries.id })
    return inserted.length > 0
  }

  private async notebookRows(userId: string, wordKey?: string): Promise<NotebookEntryDto[]> {
    const rows = await this.db
      .select({ entry: notebookEntries, dueAt: cardReviews.dueAt })
      .from(notebookEntries)
      .leftJoin(cardReviews, and(eq(cardReviews.notebookEntryId, notebookEntries.id), eq(cardReviews.userId, userId)))
      .where(wordKey ? and(eq(notebookEntries.userId, userId), eq(notebookEntries.wordKey, wordKey)) : eq(notebookEntries.userId, userId))
      .orderBy(asc(notebookEntries.word))
    const now = Date.now()
    return rows.map((row) => ({
      id: row.entry.id,
      word: row.entry.word,
      partOfSpeech: row.entry.partOfSpeech || null,
      meaning: row.entry.meaning || null,
      example: row.entry.example || null,
      topic: row.entry.topic || '',
      unit: row.entry.unit ?? null,
      color: normalizeColor(row.entry.color),
      vocabEntryId: row.entry.vocabEntryId ?? null,
      source: row.entry.source as NotebookEntryDto['source'],
      due: Boolean(row.entry.meaning && row.entry.partOfSpeech && (row.dueAt == null || row.dueAt.getTime() <= now)),
      createdAt: row.entry.createdAt.toISOString(),
    }))
  }

  private async notebookSummary(userId: string) {
    const items = await this.notebookRows(userId)
    const ready = items.filter((item) => item.meaning && item.partOfSpeech)
    const reviewed = await this.db
      .select({ id: cardReviews.notebookEntryId })
      .from(cardReviews)
      .where(and(eq(cardReviews.userId, userId), sql`${cardReviews.notebookEntryId} is not null`))
    const reviewedIds = new Set(reviewed.map((row) => row.id))
    return {
      total: items.length,
      dueCount: items.filter((item) => item.due).length,
      missingMeaning: items.filter((item) => !item.meaning || !item.partOfSpeech).length,
      newCount: ready.filter((item) => !reviewedIds.has(item.id)).length,
    }
  }

  private async catalogCounts(userId: string) {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(vocabEntries)
      .innerJoin(cardReviews, and(eq(cardReviews.vocabEntryId, vocabEntries.id), eq(cardReviews.userId, userId)))
      .where(lte(cardReviews.dueAt, new Date()))
    return row?.n ?? 0
  }

  private async catalogNewCount(userId: string) {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(vocabEntries)
      .leftJoin(cardReviews, and(eq(cardReviews.vocabEntryId, vocabEntries.id), eq(cardReviews.userId, userId)))
      .where(isNull(cardReviews.id))
    return row?.n ?? 0
  }

  private async completedLessons(userId: string) {
    const [row] = await this.db.select({ n: sql<number>`count(*)::int` }).from(grammarProgress).where(eq(grammarProgress.userId, userId))
    return row?.n ?? 0
  }

  private lessonRows() {
    return this.db
      .select({
        id: grammarLessons.id,
        title: grammarLessons.title,
        summary: grammarLessons.summary,
        body: grammarLessons.body,
        displayOrder: grammarLessons.displayOrder,
        filename: grammarLessonFiles.filename,
        sizeBytes: grammarLessonFiles.sizeBytes,
      })
      .from(grammarLessons)
      .leftJoin(grammarLessonFiles, eq(grammarLessonFiles.lessonId, grammarLessons.id))
      .orderBy(asc(grammarLessons.displayOrder), asc(grammarLessons.title))
  }

  private async lessonRow(id: string) {
    const [row] = await this.lessonRows().where(eq(grammarLessons.id, id)).limit(1)
    return row
  }

  private async count(table: typeof vocabEntries | typeof grammarLessons) {
    const [row] = await this.db.select({ n: sql<number>`count(*)::int` }).from(table)
    return row?.n ?? 0
  }
}

function markDto(row: typeof readingMarks.$inferSelect): ReadingMarkDto {
  return {
    id: row.id,
    examId: row.examId,
    targetKind: row.targetKind as ReadingMarkDto['targetKind'],
    targetId: row.targetId,
    passageLabel: row.passageLabel,
    optionKey: row.optionKey,
    start: row.startOffset,
    end: row.endOffset,
    quote: row.quote,
    color: row.color === 'yellow' || row.color === 'blue' || row.color === 'green' ? row.color : null,
    note: row.note,
  }
}

function isUniqueViolation(error: unknown) {
  let current: unknown = error
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    if ('code' in current && (current as { code?: string }).code === '23505') return true
    current = 'cause' in current ? (current as { cause?: unknown }).cause : undefined
  }
  return false
}

function toCard(
  kind: FlashcardDto['kind'],
  row: { id: string; word: string; partOfSpeech: string; meaning: string; example?: string | null; topic?: string | null; unit?: number | null },
  savedInNotebook?: boolean,
): FlashcardDto {
  return {
    kind,
    id: row.id,
    word: row.word,
    partOfSpeech: row.partOfSpeech,
    meaning: row.meaning,
    example: row.example ?? '',
    ...(row.topic ? { topic: row.topic } : {}),
    ...(row.unit != null ? { unit: row.unit } : {}),
    ...(savedInNotebook !== undefined ? { savedInNotebook } : {}),
  }
}

function pdfFilename(raw: string) {
  const base = raw.replace(/[/\\]/g, '').replace(/[\u0000-\u001f"]/g, '').trim().slice(0, 120)
  if (!base.toLowerCase().endsWith('.pdf')) return null
  return base
}

function toLesson(
  row: { id: string; title: string; summary: string; body: string; displayOrder: number; filename: string | null; sizeBytes: number | null },
  completed: boolean,
): GrammarLessonDto {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    body: row.body,
    displayOrder: row.displayOrder,
    completed,
    pdf: row.filename && row.sizeBytes != null ? { filename: row.filename, sizeBytes: row.sizeBytes } : null,
  }
}
