import {
  cleanJsonText,
  FULL_LISTENING_PARTS,
  importAuthoredExamSchema,
  listeningScanSchema,
  normalizeListeningScan,
  PART_SEED,
  type ImportAuthoredExamInput,
  type ListeningScanInput,
  type Skill,
} from '@toeic/shared'
import type { ZodError } from 'zod'

export type ParsedExamJson =
  | { ok: true; kind: 'scan'; draft: ListeningScanInput }
  | { ok: true; kind: 'authored'; draft: ImportAuthoredExamInput }
  | { ok: false; error: string }

function foreignPartCodes(raw: ImportAuthoredExamInput, skill: Skill) {
  const codes = [
    ...(raw.parts ?? []).map((p) => p.partCode),
    ...(raw.groups ?? []).map((g) => g.partCode),
    ...(raw.questions ?? []).map((q) => q.partCode),
  ]
  return [...new Set(codes.filter((code) => PART_SEED.find((p) => p.code === code)?.skill !== skill))]
}

function formatZodIssues(err: ZodError, raw: unknown): string {
  const questions =
    raw && typeof raw === 'object' && Array.isArray((raw as { questions?: unknown }).questions)
      ? ((raw as { questions: Array<{ number?: unknown }> }).questions)
      : []

  return err.issues
    .slice(0, 6)
    .map((issue) => {
      const path = issue.path
      if (path[0] === 'questions' && typeof path[1] === 'number') {
        const qNum = questions[path[1]]?.number
        const rest = path.slice(2).join('.')
        return `${typeof qNum === 'number' ? `Câu ${qNum}` : `Câu #${path[1] + 1}`}${rest ? ` (${rest})` : ''}: ${issue.message}`
      }
      const label = path.length ? path.join('.') : 'JSON'
      return `${label}: ${issue.message}`
    })
    .join(' ')
}

function looksLikeListeningScan(raw: Record<string, unknown>): boolean {
  if ('crops' in raw || 'pages' in raw || 'continued' in raw || 'testNo' in raw) return true
  if (!('parts' in raw) && Array.isArray(raw.questions)) {
    return raw.questions.some((q) => q && typeof q === 'object' && 'answer' in q)
  }
  return false
}

export function parseExamJsonInput(rawText: string, skill: Skill): ParsedExamJson {
  const cleaned = cleanJsonText(rawText)
  if (!cleaned) return { ok: false, error: 'Chưa có nội dung JSON.' }

  let raw: unknown
  try {
    raw = JSON.parse(cleaned) as unknown
  } catch {
    return { ok: false, error: 'Nội dung không phải JSON hợp lệ. Kiểm tra xem có bị cắt dở hoặc dính chữ thừa ngoài khung JSON không.' }
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'File JSON phải là một object {...}.' }
  }

  const record = raw as Record<string, unknown>
  if ('outputSchema' in record && 'instruction' in record) {
    return {
      ok: false,
      error: 'Đây là file hướng dẫn gửi cho Gemini, không phải file đề. Hãy đính kèm file này cùng PDF đề Listening cho Gemini để lấy JSON kết quả.',
    }
  }

  if (looksLikeListeningScan(record)) {
    if (skill !== 'LISTENING') {
      return { ok: false, error: 'File này là JSON đề Listening. Hãy chuyển sang tab Import đề Listening.' }
    }
    const scanParsed = listeningScanSchema.safeParse(raw)
    if (!scanParsed.success) {
      return { ok: false, error: formatZodIssues(scanParsed.error, raw) }
    }
    return { ok: true, kind: 'scan', draft: normalizeListeningScan(scanParsed.data) }
  }

  const parsed = importAuthoredExamSchema.safeParse(raw)
  if (!parsed.success) {
    return { ok: false, error: formatZodIssues(parsed.error, raw) }
  }
  const foreign = foreignPartCodes(parsed.data, skill)
  if (foreign.length > 0) {
    return {
      ok: false,
      error:
        skill === 'LISTENING'
          ? 'File này có part Reading. Hãy mở tab Import đề Reading.'
          : 'File này có part Listening. Hãy mở tab Import đề Listening.',
    }
  }
  return { ok: true, kind: 'authored', draft: parsed.data }
}

export function listeningScanProblems(draft: ListeningScanInput, pageCount = 0): string[] {
  const problems: string[] = []
  if (draft.title.trim().length < 3) problems.push('Tiêu đề cần ít nhất 3 ký tự.')
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(draft.code.trim())) problems.push('Mã đề chỉ dùng chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.')
  if (draft.continued) {
    problems.push(`JSON đang dừng ở câu ${draft.nextNumber ?? '?'}. Hãy ghép thêm phần tiếp theo trước khi lưu.`)
  }

  const cropFiles = new Set<string>()
  for (const crop of draft.crops) {
    if (cropFiles.has(crop.file)) problems.push(`Khung ${crop.file} bị khai báo hai lần.`)
    cropFiles.add(crop.file)
    if (crop.page < 1 || (pageCount > 0 && crop.page > pageCount)) {
      problems.push(`Khung ${crop.file}: trang ${crop.page} không có trong PDF${pageCount > 0 ? ` (PDF có ${pageCount} trang)` : ''}.`)
    }
    const [ymin, xmin, ymax, xmax] = crop.box
    if (ymin >= ymax || xmin >= xmax) {
      problems.push(`Khung ${crop.file}: cạnh trên phải nhỏ hơn cạnh dưới, cạnh trái nhỏ hơn cạnh phải.`)
    } else if (ymax - ymin < 20 || xmax - xmin < 20) {
      problems.push(`Khung ${crop.file}: kích thước khung quá nhỏ (cần tối thiểu 20 đơn vị mỗi chiều).`)
    }
  }

  const groupMap = new Map(draft.groups.map((g) => [g.key, g]))
  if (groupMap.size !== draft.groups.length) problems.push('Có nhóm câu hỏi bị trùng groupKey.')
  for (const group of draft.groups) {
    if (group.imageFile && !cropFiles.has(group.imageFile)) {
      problems.push(`Nhóm ${group.key} trỏ tới ảnh ${group.imageFile} nhưng chưa có khung cắt.`)
    }
  }

  const seenNumbers = new Set<number>()
  const byPart = new Map<string, number[]>()
  for (const q of draft.questions) {
    if (seenNumbers.has(q.number)) problems.push(`Câu ${q.number} bị trùng trong JSON.`)
    seenNumbers.add(q.number)
    const list = byPart.get(q.partCode) ?? []
    list.push(q.number)
    byPart.set(q.partCode, list)

    if (q.options.length < 2) problems.push(`Câu ${q.number}: cần ít nhất 2 lựa chọn.`)
    if (new Set(q.options.map((o) => o.key)).size !== q.options.length) {
      problems.push(`Câu ${q.number}: có đáp án A–D bị trùng ký tự.`)
    }
    if (q.answer && !q.options.some((o) => o.key === q.answer)) {
      problems.push(`Câu ${q.number}: đáp án ${q.answer} không nằm trong danh sách lựa chọn (${q.options.map((o) => o.key).join(', ')}).`)
    }
    if (q.groupKey) {
      const g = groupMap.get(q.groupKey)
      if (!g) problems.push(`Câu ${q.number}: không tìm thấy nhóm "${q.groupKey}".`)
      else if (g.partCode !== q.partCode) problems.push(`Câu ${q.number}: nhóm "${q.groupKey}" thuộc ${g.partCode}.`)
    }
    if (q.imageFile && !cropFiles.has(q.imageFile)) {
      problems.push(`Câu ${q.number} trỏ tới ảnh ${q.imageFile} nhưng chưa có khung cắt.`)
    }
  }

  const ranges = [...byPart.entries()]
    .map(([partCode, nums]) => ({ partCode, start: Math.min(...nums), end: Math.max(...nums) }))
    .sort((a, b) => a.start - b.start)
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].start <= ranges[i - 1].end) {
      problems.push(`Khoảng câu của ${ranges[i - 1].partCode} (${ranges[i - 1].start}–${ranges[i - 1].end}) và ${ranges[i].partCode} (${ranges[i].start}–${ranges[i].end}) bị chồng lấn.`)
    }
  }

  return problems
}

export function listeningScanWarnings(draft: ListeningScanInput): string[] {
  const warnings = [...(draft.warnings ?? [])]
  const seen = new Set(warnings)
  const add = (msg: string) => {
    if (!seen.has(msg)) {
      seen.add(msg)
      warnings.push(msg)
    }
  }

  const usedCrops = new Set<string>()
  for (const g of draft.groups) {
    if (g.imageFile) usedCrops.add(g.imageFile)
  }
  for (const q of draft.questions) {
    if (q.imageFile) usedCrops.add(q.imageFile)
    if (q.partCode === 'PART_1' && !q.imageFile) {
      add(`Câu ${q.number} (Part 1) chưa có khung ảnh chụp.`)
    }
    if (q.partCode === 'PART_3' || q.partCode === 'PART_4') {
      if (!q.prompt.trim()) add(`Câu ${q.number} chưa có nội dung câu hỏi.`)
      if (q.options.some((o) => !o.text.trim())) add(`Câu ${q.number} có lựa chọn bị trống chữ.`)
    }
  }

  for (const group of draft.groups) {
    if (group.imageFile) continue
    const inGroup = draft.questions.filter((q) => q.groupKey === group.key)
    if (groupMentionsGraphic(group, inGroup)) {
      add(`Nhóm ${group.key} có câu hỏi nhắc tới biểu đồ ("Look at the graphic") nhưng chưa có khung ảnh. Hãy bấm "+ Thêm khung biểu đồ" ở nhóm đó.`)
    }
  }

  const partsPresent = new Set(draft.questions.map((q) => q.partCode))
  if (FULL_LISTENING_PARTS.every((code) => partsPresent.has(code)) && draft.questions.length < 100) {
    const have = new Set(draft.questions.map((q) => q.number))
    const missing: number[] = []
    for (let n = 1; n <= 100; n++) if (!have.has(n)) missing.push(n)
    add(`Đề Listening chưa đủ 100 câu (thiếu ${missing.length} câu: ${missing.slice(0, 10).join(', ')}${missing.length > 10 ? '…' : ''}). Đề sẽ được lưu ở dạng bản nháp.`)
  }

  for (const crop of draft.crops) {
    if (!usedCrops.has(crop.file)) {
      add(`Khung cắt ${crop.file} chưa được gắn cho câu hỏi hoặc nhóm nào.`)
    }
  }

  return warnings
}

export type ListeningScanImageTarget = {
  id: string
  anchorId: string
  partCode: string
  kind: 'group' | 'question'
  label: string
  title: string
  hasCrop: boolean
}

export function scanGroupAnchorId(partCode: string, groupKey: string): string {
  return `scan-group-${partCode}-${groupKey}`
}

export function scanQuestionAnchorId(partCode: string, questionNumber: number): string {
  return `scan-question-${partCode}-${questionNumber}`
}

function groupMentionsGraphic(
  group: ListeningScanInput['groups'][number],
  inGroup: ReadonlyArray<ListeningScanInput['questions'][number]>,
): boolean {
  return (
    /\bgraphic\b/i.test(group.instructions ?? '') ||
    inGroup.some((q) => /\b(look at|refer to) the (graphic|chart|table|map|schedule|diagram|floor plan)\b/i.test(q.prompt))
  )
}

function compactGroupLabel(groupKey: string, nums: number[]): string {
  if (groupKey.length <= 8) return groupKey
  if (nums.length === 1) return `Câu ${nums[0]}`
  if (nums.length > 1) return `q${nums[0]}-${nums[nums.length - 1]}`
  return groupKey
}

/**
 * Lists all image-bearing (or graphic-prompted) items in exact top-to-bottom DOM render order
 * so the review dock can jump straight to each CropEditor.
 */
export function listeningScanImageTargets(draft: ListeningScanInput): ListeningScanImageTarget[] {
  const order = new Map(PART_SEED.map((part, index) => [part.code, index]))
  const partCodes = new Set<string>()
  for (const group of draft.groups) partCodes.add(group.partCode)
  for (const question of draft.questions) partCodes.add(question.partCode)
  const orderedParts = [...partCodes].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99))

  const cropFiles = new Set(draft.crops.map((c) => c.file))
  const groupImageByKey = new Map(draft.groups.map((g) => [g.key, g.imageFile ?? undefined]))
  const targets: ListeningScanImageTarget[] = []

  for (const partCode of orderedParts) {
    for (const group of draft.groups) {
      if (group.partCode !== partCode) continue
      const inGroup = draft.questions.filter((q) => q.groupKey === group.key)
      if (!group.imageFile && !groupMentionsGraphic(group, inGroup)) continue
      const hasCrop = Boolean(group.imageFile && cropFiles.has(group.imageFile))
      const nums = inGroup.map((q) => q.number).sort((a, b) => a - b)
      const anchorId = scanGroupAnchorId(group.partCode, group.key)
      targets.push({
        id: anchorId,
        anchorId,
        partCode: group.partCode,
        kind: 'group',
        label: compactGroupLabel(group.key, nums),
        title: `Nhóm ${group.key}${hasCrop ? '' : ' (chưa có khung ảnh)'}`,
        hasCrop,
      })
    }

    for (const question of draft.questions) {
      if (question.partCode !== partCode) continue
      const groupImageFile = question.groupKey ? groupImageByKey.get(question.groupKey) : undefined
      const ownImageFile = question.imageFile && question.imageFile !== groupImageFile ? question.imageFile : undefined
      if (!ownImageFile && question.partCode !== 'PART_1') continue
      const hasCrop = Boolean(ownImageFile && cropFiles.has(ownImageFile))
      const anchorId = scanQuestionAnchorId(question.partCode, question.number)
      targets.push({
        id: anchorId,
        anchorId,
        partCode: question.partCode,
        kind: 'question',
        label: `Câu ${question.number}`,
        title: `Câu ${question.number}${hasCrop ? '' : ' (chưa có khung ảnh)'}`,
        hasCrop,
      })
    }
  }

  return targets
}
