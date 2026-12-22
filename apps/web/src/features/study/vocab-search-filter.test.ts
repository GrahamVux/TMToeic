import type { VocabEntryDto } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import { filterVocabItems, foldVi, normalizePosCategory } from './vocab-search-filter'

const SAMPLE_ITEMS: VocabEntryDto[] = [
  {
    id: '1',
    word: 'agreement',
    partOfSpeech: 'noun',
    meaning: 'hợp đồng, thỏa thuận',
    example: 'Both parties signed the agreement.',
    set: { topic: 'Công sở', title: '200 Từ TOEIC', unit: 1 },
    savedInNotebook: true,
  },
  {
    id: '2',
    word: 'adjourn',
    partOfSpeech: 'v.',
    meaning: 'tạm hoãn, kết thúc (cuộc họp)',
    example: '',
    set: { topic: 'Công sở', title: '200 Từ TOEIC', unit: 1 },
    savedInNotebook: false,
  },
  {
    id: '3',
    word: 'adjacent',
    partOfSpeech: 'adj.',
    meaning: 'liền kề, ngay cạnh',
    example: '',
    set: { topic: 'Công sở', title: '200 Từ TOEIC', unit: 4 },
    savedInNotebook: false,
  },
  {
    id: '4',
    word: 'quarterly',
    partOfSpeech: 'adverb',
    meaning: 'hằng quý',
    example: '',
    set: { topic: 'Công sở', title: '200 Từ TOEIC', unit: 2 },
    savedInNotebook: true,
  },
  {
    id: '5',
    word: 'delegate',
    partOfSpeech: 'verb',
    meaning: 'ủy thác, phân công',
    example: '',
    set: { topic: 'Công sở', title: '200 Từ TOEIC', unit: 3 },
    savedInNotebook: false,
  },
]

describe('vocab-search-filter', () => {
  it('normalizes part of speech abbreviations and Vietnamese labels', () => {
    expect(normalizePosCategory('n.')).toBe('noun')
    expect(normalizePosCategory('Danh từ')).toBe('noun')
    expect(normalizePosCategory('v.')).toBe('verb')
    expect(normalizePosCategory('adj.')).toBe('adjective')
    expect(normalizePosCategory('adv')).toBe('adverb')
    expect(normalizePosCategory('phrase')).toBe('other')
  })

  it('folds Vietnamese diacritics and đ/Đ', () => {
    expect(foldVi('Hợp đồng & Điều khoản')).toBe('hop dong & dieu khoan')
  })

  it('filters by unit, part of speech, saved status, and accent-insensitive query', () => {
    expect(filterVocabItems(SAMPLE_ITEMS, { query: '', unit: 1, pos: 'all', saved: 'all' }).map((i) => i.word)).toEqual([
      'agreement',
      'adjourn',
    ])

    expect(filterVocabItems(SAMPLE_ITEMS, { query: '', unit: 'all', pos: 'adjective', saved: 'all' }).map((i) => i.word)).toEqual([
      'adjacent',
    ])

    expect(filterVocabItems(SAMPLE_ITEMS, { query: '', unit: 'all', pos: 'all', saved: 'saved' }).map((i) => i.word)).toEqual([
      'agreement',
      'quarterly',
    ])

    expect(filterVocabItems(SAMPLE_ITEMS, { query: '', unit: 'all', pos: 'all', saved: 'unsaved' }).map((i) => i.word)).toEqual([
      'adjourn',
      'adjacent',
      'delegate',
    ])

    expect(filterVocabItems(SAMPLE_ITEMS, { query: 'hop dong', unit: 'all', pos: 'all', saved: 'all' }).map((i) => i.word)).toEqual([
      'agreement',
    ])

    expect(filterVocabItems(SAMPLE_ITEMS, { query: 'tam hoan', unit: 1, pos: 'verb', saved: 'unsaved' }).map((i) => i.word)).toEqual([
      'adjourn',
    ])
  })
})
