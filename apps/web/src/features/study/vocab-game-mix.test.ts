import { splitBilingualExample } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import { buildMixSteps, mixTotalPoints, type GameWord } from './vocab-game-mix'

const WORDS: GameWord[] = Array.from({ length: 8 }, (_, i) => ({
  kind: 'CATALOG',
  id: `00000000-0000-4000-8000-00000000000${i + 1}`,
  word: `word${i + 1}`,
  partOfSpeech: 'noun',
  meaning: `nghĩa ${i + 1}`,
  example: `Example ${i + 1} is useful. (Ví dụ ${i + 1} rất hữu ích.)`,
}))

describe('splitBilingualExample', () => {
  it('splits trailing Vietnamese translation onto a separate field', () => {
    expect(
      splitBilingualExample('All suppliers must comply with safety standards. (Mọi nhà cung cấp phải tuân thủ tiêu chuẩn an toàn.)'),
    ).toEqual({
      english: 'All suppliers must comply with safety standards.',
      vietnamese: 'Mọi nhà cung cấp phải tuân thủ tiêu chuẩn an toàn.',
    })
  })

  it('preserves English parentheticals without Vietnamese characters', () => {
    expect(splitBilingualExample('The meeting starts at 9:00 AM (UTC+7).')).toEqual({
      english: 'The meeting starts at 9:00 AM (UTC+7).',
      vietnamese: null,
    })
    expect(splitBilingualExample('Bring your ID (passport or badge)')).toEqual({
      english: 'Bring your ID (passport or badge)',
      vietnamese: null,
    })
  })

  it('handles empty input cleanly', () => {
    expect(splitBilingualExample('   ')).toEqual({ english: '', vietnamese: null })
  })
})

describe('buildMixSteps', () => {
  it('returns empty array when fewer than 4 words', () => {
    expect(buildMixSteps(WORDS.slice(0, 3))).toEqual([])
  })

  it('interleaves MATCH (4 pairs), QUIZ, and SPELL steps with exact point total', () => {
    const steps = buildMixSteps(WORDS)
    const types = new Set(steps.map((s) => s.type))
    expect(types).toEqual(new Set(['MATCH', 'QUIZ', 'SPELL']))
    const matchSteps = steps.filter((s) => s.type === 'MATCH')
    expect(matchSteps.length).toBe(2)
    expect(matchSteps.every((s) => s.pairs.length === 4)).toBe(true)
    const quizSteps = steps.filter((s) => s.type === 'QUIZ')
    expect(quizSteps.every((s) => s.options.length === 4)).toBe(true)
    expect(mixTotalPoints(steps)).toBe(8 + quizSteps.length + steps.filter((s) => s.type === 'SPELL').length)
  })
})
