import { type VocabGameKind } from '@toeic/shared'

export type GameWord = {
  kind: 'CATALOG' | 'NOTEBOOK'
  id: string
  word: string
  partOfSpeech: string
  meaning: string
  example: string
}

export type MixStep =
  | { type: 'MATCH'; id: string; pairs: GameWord[] }
  | { type: 'QUIZ'; id: string; target: GameWord; options: GameWord[] }
  | { type: 'SPELL'; id: string; target: GameWord }

export const VOCAB_GAME_LABELS: Record<VocabGameKind, string> = {
  MATCH: 'Ghép cặp',
  QUIZ: 'Đấu trí 4 đáp án',
  SPELL: 'Gõ chính tả',
  MIX: 'Trộn 3 game',
}

export function shuffleList<T>(list: readonly T[]): T[] {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
  }
  return arr
}

/**
 * Build a unified randomly interleaved sequence combining:
 * - mini 4-pair MATCH rounds
 * - single 4-option QUIZ questions
 * - single SPELL questions
 */
export function buildMixSteps(words: readonly GameWord[]): MixStep[] {
  if (words.length < 4) return []
  const pool = shuffleList(words)
  const steps: MixStep[] = []

  // Up to 1 mini-match round for 4-7 words, or 2 mini-match rounds for 8+ words.
  const matchRoundCount = pool.length >= 8 ? 2 : 1
  for (let r = 0; r < matchRoundCount; r++) {
    const offset = r * 4
    const slice = pool.slice(offset, offset + 4)
    if (slice.length === 4) {
      steps.push({ type: 'MATCH', id: `mix-match-${r}`, pairs: slice })
    }
  }

  // Pick up to 4 QUIZ + 4 SPELL questions spread across the shuffled pool.
  const quizTargets = shuffleList(pool).slice(0, Math.min(4, pool.length))
  quizTargets.forEach((target, i) => {
    const distractors = shuffleList(words.filter((w) => w.id !== target.id)).slice(0, 3)
    steps.push({
      type: 'QUIZ',
      id: `mix-quiz-${i}-${target.id}`,
      target,
      options: shuffleList([target, ...distractors]),
    })
  })

  const spellTargets = shuffleList(pool).slice(0, Math.min(3, pool.length))
  spellTargets.forEach((target, i) => {
    steps.push({
      type: 'SPELL',
      id: `mix-spell-${i}-${target.id}`,
      target,
    })
  })

  return shuffleList(steps)
}

export function mixTotalPoints(steps: readonly MixStep[]): number {
  return steps.reduce((sum, step) => sum + (step.type === 'MATCH' ? step.pairs.length : 1), 0)
}
