import type { VocabEntryDto } from '@toeic/shared'

export type UnitFilter = 'all' | number
export type PosFilter = 'all' | 'noun' | 'verb' | 'adjective' | 'adverb'
export type SavedFilter = 'all' | 'unsaved' | 'saved'

export type VocabSearchFilters = {
  query: string
  unit: UnitFilter
  pos: PosFilter
  saved: SavedFilter
}

/** Normalizes part-of-speech labels (full English, abbreviations, or Vietnamese) into canonical filter buckets. */
export function normalizePosCategory(pos: string): 'noun' | 'verb' | 'adjective' | 'adverb' | 'other' {
  const cleaned = pos.trim().toLowerCase().replace(/\.+$/, '')
  if (cleaned === 'noun' || cleaned === 'n' || cleaned === 'danh từ' || cleaned === 'danh tu') return 'noun'
  if (cleaned === 'verb' || cleaned === 'v' || cleaned === 'động từ' || cleaned === 'dong tu') return 'verb'
  if (cleaned === 'adjective' || cleaned === 'adj' || cleaned === 'a' || cleaned === 'tính từ' || cleaned === 'tinh tu') return 'adjective'
  if (cleaned === 'adverb' || cleaned === 'adv' || cleaned === 'trạng từ' || cleaned === 'trang tu') return 'adverb'
  return 'other'
}

/** Strips Vietnamese diacritics and normalizes case for accent-insensitive search matching. */
export function foldVi(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim()
}

/** Filters vocabulary entries by unit, part of speech, notebook saved status, and search query. */
export function filterVocabItems(items: ReadonlyArray<VocabEntryDto>, filters: VocabSearchFilters): VocabEntryDto[] {
  const rawQuery = filters.query.trim().toLowerCase()
  const foldedQuery = foldVi(filters.query)

  return items.filter((item) => {
    if (filters.unit !== 'all' && item.set?.unit !== filters.unit) return false
    if (filters.pos !== 'all' && normalizePosCategory(item.partOfSpeech) !== filters.pos) return false
    if (filters.saved === 'saved' && !item.savedInNotebook) return false
    if (filters.saved === 'unsaved' && item.savedInNotebook) return false

    if (!rawQuery) return true
    if (item.word.toLowerCase().includes(rawQuery) || item.meaning.toLowerCase().includes(rawQuery)) return true
    return foldVi(item.meaning).includes(foldedQuery)
  })
}
