import { Button, buttonClasses } from '@/components/ui/Button'
import { Badge, Card, ProgressBar } from '@/components/ui/Primitives'
import { PageLoading } from '@/components/ui/LoadingScreen'
import { useAssignment, useCompleteVocabGameAssignment } from '@/features/assignments/assignments.queries'
import { PetItemIcon } from '@/features/pets/PetItemIcon'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { cn } from '@/lib/cn'
import {
  NOTEBOOK_CARD_COLORS,
  UNASSIGNED_VOCAB_SET,
  VOCAB_GAME_DAILY_XP_CAP,
  VOCAB_GAME_KINDS,
  getPetItemLabel,
  splitBilingualExample,
  type NotebookCardColor,
  type PetFoodId,
  type VocabGameKind,
} from '@toeic/shared'
import {
  Award,
  CheckCircle2,
  Flame,
  Gamepad2,
  Gift,
  HelpCircle,
  Keyboard,
  Layers,
  Lock,
  RotateCcw,
  Shuffle,
  Sparkles,
  Timer,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { UnitSliderBar, VocabNav } from './VocabCourse'
import { useCompleteVocabGame, useNotebook, useVocabCourse, useVocabGameStatus, useVocabUnitDetail } from './study.queries'
import {
  VOCAB_GAME_LABELS,
  buildMixSteps,
  mixTotalPoints,
  shuffleList as shuffle,
  type GameWord,
  type MixStep,
} from './vocab-game-mix'

type ReviewOutcome = { kind: 'CATALOG' | 'NOTEBOOK'; id: string; result: 'AGAIN' | 'GOOD' }

type LastResult = {
  score: number
  total: number
  xpAwarded: number
  assignment?: {
    firstCompletion: boolean
    rewardPointsAwarded: number
    rewardFoodId: PetFoodId | null
    rewardFoodQty: number
  }
}

function maskWordInSentence(sentence: string, word: string): string {
  if (!sentence.trim()) return ''
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!escaped) return sentence
  const re = new RegExp(`\\b${escaped}[a-z]*\\b`, 'gi')
  return sentence.replace(re, '_____')
}

function BilingualExample({ example, maskWord, className }: { example: string; maskWord?: string; className?: string }) {
  if (!example.trim()) return null
  const { english, vietnamese } = splitBilingualExample(example)
  const shownEn = maskWord ? maskWordInSentence(english, maskWord) : english
  return (
    <div className={cn('space-y-1', className)}>
      <p className="italic text-ink-soft">“{shownEn}”</p>
      {vietnamese ? <p className="text-ink-soft/85">({vietnamese})</p> : null}
    </div>
  )
}

function parseGameKind(raw: string | null): VocabGameKind {
  return (VOCAB_GAME_KINDS as readonly string[]).includes(raw ?? '') ? (raw as VocabGameKind) : 'MATCH'
}

export function VocabGamesPage() {
  const [params] = useSearchParams()
  const assignmentId = params.get('assignmentId') ?? undefined
  const paramSource = params.get('source') === 'notebook' ? 'notebook' : 'catalog'
  const paramSet = params.get('set') ?? ''
  const paramUnit = Number(params.get('unit')) || 1
  const paramTopic = params.get('topic') ?? ''
  const paramColor = (NOTEBOOK_CARD_COLORS as readonly string[]).includes(params.get('color') ?? '')
    ? (params.get('color') as NotebookCardColor)
    : 'all'
  const paramGame = parseGameKind(params.get('game'))

  const assignmentQuery = useAssignment(assignmentId)
  const assigned = assignmentQuery.data?.kind === 'VOCAB_GAME' ? assignmentQuery.data : null
  const assignedCfg = assigned?.vocabGame ?? null

  const [source, setSource] = useState<'catalog' | 'notebook'>(paramSource)
  const [setId, setSetId] = useState(paramSet)
  const [unit, setUnit] = useState(paramUnit)
  const [nbTopic, setNbTopic] = useState(paramTopic)
  const [nbColor, setNbColor] = useState<NotebookCardColor | 'all'>(paramColor)
  const [gameKind, setGameKind] = useState<VocabGameKind>(paramGame)
  const [sessionId, setSessionId] = useState(1)
  const [lastResult, setLastResult] = useState<LastResult | null>(null)

  // Re-sync local state on in-page URL param changes (e.g. clicking another assignment or link).
  useEffect(() => {
    if (assignedCfg) {
      setSource('catalog')
      setSetId(assignedCfg.vocabSetId)
      setUnit(assignedCfg.unitIndex)
      setGameKind(assignedCfg.gameKind)
      setLastResult(null)
      setSessionId((s) => s + 1)
      return
    }
    setSource(paramSource)
    if (paramSet) setSetId(paramSet)
    if (params.get('unit')) setUnit(paramUnit)
    setNbTopic(paramTopic)
    setNbColor(paramColor)
    if (params.get('game')) setGameKind(paramGame)
    setLastResult(null)
  }, [assignmentId, assignedCfg?.vocabSetId, assignedCfg?.unitIndex, assignedCfg?.gameKind, paramSource, paramSet, paramUnit, paramTopic, paramColor, paramGame, params])

  const course = useVocabCourse()
  const notebook = useNotebook()
  const status = useVocabGameStatus()
  const complete = useCompleteVocabGame()
  const completeAssigned = useCompleteVocabGameAssignment()

  const sets = (course.data?.sets ?? []).filter((s) => s.id !== UNASSIGNED_VOCAB_SET)
  const effectiveSource = assignedCfg ? 'catalog' : source
  const selectedSet = assignedCfg
    ? sets.find((s) => s.id === assignedCfg.vocabSetId)
    : sets.find((s) => s.id === setId) ?? sets[0]
  const effectiveSetId = assignedCfg ? assignedCfg.vocabSetId : (selectedSet?.id ?? '')
  const effectiveUnit = assignedCfg ? assignedCfg.unitIndex : unit
  const effectiveGameKind = assignedCfg ? assignedCfg.gameKind : gameKind

  useEffect(() => {
    if (!assignedCfg && selectedSet && !selectedSet.units.some((u) => u.index === unit)) {
      setUnit(selectedSet.units[0]?.index ?? 1)
    }
  }, [assignedCfg, selectedSet, unit])

  const unitDetail = useVocabUnitDetail(
    effectiveSetId,
    effectiveUnit,
    effectiveSource === 'catalog' && Boolean(effectiveSetId),
  )

  const deckWords: GameWord[] = useMemo(() => {
    if (effectiveSource === 'catalog') {
      return (unitDetail.data?.items ?? [])
        .filter((w) => w.meaning && w.partOfSpeech)
        .map((w) => ({
          kind: 'CATALOG',
          id: w.id,
          word: w.word,
          partOfSpeech: w.partOfSpeech,
          meaning: w.meaning,
          example: w.example,
        }))
    }
    return (notebook.data?.items ?? [])
      .filter((n) => n.meaning && n.partOfSpeech)
      .filter((n) => !nbTopic || n.topic === nbTopic)
      .filter((n) => nbColor === 'all' || n.color === nbColor)
      .map((n) => ({
        kind: 'NOTEBOOK',
        id: n.id,
        word: n.word,
        partOfSpeech: n.partOfSpeech ?? '',
        meaning: n.meaning ?? '',
        example: n.example ?? '',
      }))
  }, [effectiveSource, unitDetail.data?.items, notebook.data?.items, nbTopic, nbColor])

  const deckLabel =
    effectiveSource === 'catalog'
      ? `${assignedCfg?.vocabSetTitle ?? selectedSet?.title ?? 'Kho từ'} · Unit ${effectiveUnit}`
      : `Sổ tay${nbTopic ? ` · ${nbTopic}` : ''}`

  const nbTopics = [...new Set((notebook.data?.items ?? []).map((i) => i.topic.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'))

  if (course.isPending || notebook.isPending || (assignmentId && assignmentQuery.isPending)) {
    return <PageLoading message="Đang chuẩn bị phòng chơi từ vựng…" />
  }
  if (course.error || notebook.error) return <QueryErrorRedirect error={course.error ?? notebook.error} />
  if (assignmentId && assignmentQuery.error) return <QueryErrorRedirect error={assignmentQuery.error} />

  const minWords = effectiveGameKind === 'SPELL' ? 1 : 4
  const isSubmitting = complete.isPending || completeAssigned.isPending
  const submitError = complete.isError || completeAssigned.isError

  function finishSession(kind: VocabGameKind, score: number, totalItems: number, reviewedCards: ReviewOutcome[]) {
    if (assigned && assignmentId) {
      void completeAssigned
        .mutateAsync({
          id: assignmentId,
          input: { score, totalItems, reviewedCards },
        })
        .then((res) =>
          setLastResult({
            score: res.score,
            total: res.totalItems,
            xpAwarded: res.xpAwarded,
            assignment: {
              firstCompletion: res.firstCompletion,
              rewardPointsAwarded: res.rewardPointsAwarded,
              rewardFoodId: res.rewardFoodId,
              rewardFoodQty: res.rewardFoodQty,
            },
          }),
        )
      return
    }
    void complete
      .mutateAsync({ gameKind: kind, deckLabel, score, totalItems, reviewedCards })
      .then((res) => setLastResult({ score, total: totalItems, xpAwarded: res.xpAwarded }))
  }

  function restart(nextKind?: VocabGameKind) {
    if (!assignedCfg && nextKind) setGameKind(nextKind)
    setLastResult(null)
    setSessionId((s) => s + 1)
  }

  const todayXp = status.data?.todayGameXp ?? 0
  const capPct = Math.min(100, Math.round((todayXp / VOCAB_GAME_DAILY_XP_CAP) * 100))
  const reward = assigned?.reward ?? null

  return (
    <div className="space-y-6">
      <VocabNav current="games" />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-gold-deep uppercase">Học tập qua trò chơi</p>
          <h1 className="serif mt-2 text-3xl sm:text-4xl">Đấu trường Từ vựng TOEIC</h1>
          <p className="mt-1.5 text-sm text-ink-soft">
            Chơi ghép cặp, phản xạ 4 đáp án, chính tả hoặc trộn cả 3 để ghi nhớ từ vựng và nhận tối đa {VOCAB_GAME_DAILY_XP_CAP} EXP/ngày cho Bảng xếp hạng.
          </p>
        </div>

        <Card className="min-w-[230px] px-4 py-3">
          <div className="flex items-center justify-between gap-3 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-gold-deep">
              <Zap className="size-4 text-warn" /> EXP Game hôm nay
            </span>
            <span className="tabular-nums text-ink">{todayXp} / {VOCAB_GAME_DAILY_XP_CAP} EXP</span>
          </div>
          <ProgressBar className="mt-2" value={capPct} />
        </Card>
      </header>

      {assigned && assignedCfg ? (
        <Card className="border-button/40 bg-paper p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={assigned.myProgress?.status === 'COMPLETED' ? 'olive' : 'gold'}>
                  <Lock className="mr-1 inline size-3" /> Bài tập được giao
                </Badge>
                <Badge tone="teal">{VOCAB_GAME_LABELS[assignedCfg.gameKind]}</Badge>
              </div>
              <h2 className="text-lg font-bold text-ink">{assigned.title}</h2>
              <p className="text-sm text-ink-soft">
                {assignedCfg.vocabSetTitle} · Unit {assignedCfg.unitIndex}
                {assigned.dueAt ? ` · Hạn ${new Date(assigned.dueAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
              </p>
              {reward && (reward.rewardPoints > 0 || (reward.foodId && reward.foodQty > 0)) ? (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1 text-gold-deep">
                    <Gift className="size-3.5" /> Thưởng lần đầu:
                  </span>
                  {reward.rewardPoints > 0 ? (
                    <span className="rounded-full border border-warn/35 bg-warn-soft px-2.5 py-0.5 text-warn">
                      +{reward.rewardPoints} điểm thưởng
                    </span>
                  ) : null}
                  {reward.foodId && reward.foodQty > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-gold/35 bg-cream px-2.5 py-0.5 text-ink">
                      <PetItemIcon itemId={reward.foodId} size="xs" className="size-4" />
                      +{reward.foodQty} {getPetItemLabel(reward.foodId)}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
            <Link to="/assignments" className={buttonClasses('paper', 'text-xs')}>
              Về danh sách bài tập
            </Link>
          </div>
        </Card>
      ) : (
        /* Deck + Mode Picker */
        <Card className="p-5">
          <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={source === 'catalog'}
                  onClick={() => { setSource('catalog'); restart() }}
                  className={cn(
                    'min-h-10 rounded-full px-4 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                    source === 'catalog' ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft',
                  )}
                >
                  <Layers className="mr-1 inline size-3.5" /> Bộ từ & Unit có sẵn
                </button>
                <button
                  type="button"
                  aria-pressed={source === 'notebook'}
                  onClick={() => { setSource('notebook'); restart() }}
                  className={cn(
                    'min-h-10 rounded-full px-4 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                    source === 'notebook' ? 'bg-button text-button-ink' : 'bg-paper-2 text-ink-soft hover:bg-button-soft',
                  )}
                >
                  <Sparkles className="mr-1 inline size-3.5" /> Sổ tay cá nhân
                </button>
              </div>

              {source === 'catalog' ? (
                <div className="min-w-0 space-y-2.5">
                  <select
                    aria-label="Chọn bộ từ"
                    className="h-10 w-full max-w-sm rounded-xl border border-gold/35 bg-cream px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                    value={selectedSet?.id ?? ''}
                    onChange={(e) => { setSetId(e.target.value); setLastResult(null); setSessionId((s) => s + 1) }}
                  >
                    {sets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} ({s.topic})
                      </option>
                    ))}
                  </select>
                  <UnitSliderBar
                    units={selectedSet?.units ?? []}
                    activeUnit={unit}
                    label="Trượt chọn Unit"
                    onSelectUnit={(u) => {
                      setUnit(u)
                      setLastResult(null)
                      setSessionId((s) => s + 1)
                    }}
                  />
                </div>
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  <select
                    aria-label="Lọc chủ đề sổ tay"
                    className="h-10 rounded-xl border border-gold/35 bg-cream px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                    value={nbTopic}
                    onChange={(e) => { setNbTopic(e.target.value); setLastResult(null); setSessionId((s) => s + 1) }}
                  >
                    <option value="">Tất cả chủ đề</option>
                    {nbTopics.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Lọc màu ô sổ tay"
                    className="h-10 rounded-xl border border-gold/35 bg-cream px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                    value={nbColor}
                    onChange={(e) => { setNbColor(e.target.value as NotebookCardColor | 'all'); setLastResult(null); setSessionId((s) => s + 1) }}
                  >
                    <option value="all">Tất cả màu ô</option>
                    <option value="rose">Đỏ — Hay quên</option>
                    <option value="amber">Vàng — Cần chú ý</option>
                    <option value="emerald">Xanh lá — Đã thuộc</option>
                    <option value="sky">Xanh dương — Từ bẫy</option>
                    <option value="violet">Tím — Cụm từ</option>
                    <option value="default">Mặc định</option>
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ['MATCH', VOCAB_GAME_LABELS.MATCH, Gamepad2],
                  ['QUIZ', VOCAB_GAME_LABELS.QUIZ, HelpCircle],
                  ['SPELL', VOCAB_GAME_LABELS.SPELL, Keyboard],
                  ['MIX', VOCAB_GAME_LABELS.MIX, Shuffle],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={gameKind === id}
                  onClick={() => restart(id)}
                  className={cn(
                    'flex flex-col items-center justify-center gap-1 rounded-2xl border px-3 py-2.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                    gameKind === id ? 'border-button bg-button text-button-ink shadow-xs' : 'border-gold/30 bg-paper text-ink-soft hover:border-gold-deep',
                  )}
                >
                  <Icon className="size-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </Card>
      )}

      {submitError ? (
        <p className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
          Không lưu được kết quả ván chơi.
        </p>
      ) : null}

      {effectiveSource === 'catalog' && Boolean(effectiveSetId) && unitDetail.isPending ? (
        <PageLoading message="Đang nạp bộ từ cho trò chơi…" />
      ) : effectiveSource === 'catalog' && Boolean(effectiveSetId) && unitDetail.error ? (
        <Card className="border-danger/30 bg-danger-soft p-6">
          <p className="text-sm text-danger" role="alert">
            Không tải được danh sách từ của Unit này.
          </p>
        </Card>
      ) : deckWords.length < minWords ? (
        <Card className="p-8 text-center">
          <h2 className="serif text-2xl">Cần ít nhất {minWords} từ có đủ nghĩa</h2>
          <p className="mt-2 text-sm text-ink-soft">
            Bộ lọc “{deckLabel}” hiện chỉ có {deckWords.length} từ đủ nghĩa & loại từ. Hãy chọn Unit khác hoặc bổ sung nghĩa trong Sổ tay cá nhân.
          </p>
        </Card>
      ) : lastResult ? (
        <Card className="mx-auto max-w-xl p-8 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-teal-soft text-gold-deep">
            <Award className="size-7" />
          </div>
          <h2 className="serif mt-4 text-3xl text-ink">
            {lastResult.assignment ? 'Đã hoàn thành bài tập trò chơi!' : 'Hoàn thành ván chơi!'}
          </h2>
          <p className="mt-2 text-sm text-ink-soft">
            Bộ từ: <strong>{deckLabel}</strong> • Đạt <strong>{lastResult.score}/{lastResult.total}</strong> điểm chính xác
          </p>

          {lastResult.assignment ? (
            <div className="mt-4 space-y-2">
              {lastResult.assignment.firstCompletion &&
              (lastResult.assignment.rewardPointsAwarded > 0 ||
                (lastResult.assignment.rewardFoodId && lastResult.assignment.rewardFoodQty > 0)) ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {lastResult.assignment.rewardPointsAwarded > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/35 bg-warn-soft px-3.5 py-1.5 text-sm font-bold text-warn">
                      <Gift className="size-4" /> +{lastResult.assignment.rewardPointsAwarded} điểm thưởng
                    </span>
                  ) : null}
                  {lastResult.assignment.rewardFoodId && lastResult.assignment.rewardFoodQty > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-paper-2 px-3.5 py-1.5 text-sm font-bold text-ink">
                      <PetItemIcon itemId={lastResult.assignment.rewardFoodId} size="xs" />
                      +{lastResult.assignment.rewardFoodQty} {getPetItemLabel(lastResult.assignment.rewardFoodId)}
                    </span>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs font-semibold text-ink-soft">
                  {lastResult.assignment.firstCompletion
                    ? 'Bài tập đã được ghi nhận hoàn thành.'
                    : 'Bạn đã hoàn thành trước đó — điểm cao nhất đã được cập nhật (thưởng chỉ nhận 1 lần).'}
                </p>
              )}
            </div>
          ) : null}

          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-warn/30 bg-warn-soft px-4 py-2 text-sm font-bold text-warn">
            <Sparkles className="size-4" />
            {lastResult.xpAwarded > 0
              ? `+${lastResult.xpAwarded} EXP đã cộng vào Bảng xếp hạng`
              : `Bạn đã đạt trần ${VOCAB_GAME_DAILY_XP_CAP} EXP/ngày (tiến độ SRS vẫn được ghi nhận)`}
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button disabled={isSubmitting} onClick={() => restart()}>
              <RotateCcw className="size-4" /> {lastResult.assignment ? 'Chơi lại' : 'Chơi ván mới'}
            </Button>
            {lastResult.assignment ? (
              <Link to="/assignments" className={buttonClasses('paper')}>
                Về danh sách bài tập
              </Link>
            ) : (
              <Button
                variant="paper"
                onClick={() =>
                  restart(
                    effectiveGameKind === 'MATCH'
                      ? 'QUIZ'
                      : effectiveGameKind === 'QUIZ'
                        ? 'SPELL'
                        : effectiveGameKind === 'SPELL'
                          ? 'MIX'
                          : 'MATCH',
                  )
                }
              >
                Đổi trò chơi khác
              </Button>
            )}
          </div>
        </Card>
      ) : effectiveGameKind === 'MATCH' ? (
        <MatchGameBoard
          key={`match-${sessionId}-${deckLabel}`}
          words={deckWords}
          onFinish={(score, total, reviews) => finishSession('MATCH', score, total, reviews)}
        />
      ) : effectiveGameKind === 'QUIZ' ? (
        <QuizGameBoard
          key={`quiz-${sessionId}-${deckLabel}`}
          words={deckWords}
          onFinish={(score, total, reviews) => finishSession('QUIZ', score, total, reviews)}
        />
      ) : effectiveGameKind === 'SPELL' ? (
        <SpellGameBoard
          key={`spell-${sessionId}-${deckLabel}`}
          words={deckWords}
          onFinish={(score, total, reviews) => finishSession('SPELL', score, total, reviews)}
        />
      ) : (
        <MixGameBoard
          key={`mix-${sessionId}-${deckLabel}`}
          words={deckWords}
          onFinish={(score, total, reviews) => finishSession('MIX', score, total, reviews)}
        />
      )}
    </div>
  )
}

function MatchGameBoard({
  words,
  onFinish,
}: {
  words: GameWord[]
  onFinish: (score: number, total: number, reviews: ReviewOutcome[]) => void
}) {
  const sample = useMemo(() => shuffle(words).slice(0, Math.min(6, words.length)), [words])
  const [leftItems] = useState(() => shuffle(sample))
  const [rightItems] = useState(() => shuffle(sample))
  const [pickedWord, setPickedWord] = useState<string | null>(null)
  const [pickedMeaning, setPickedMeaning] = useState<string | null>(null)
  const [matched, setMatched] = useState<Set<string>>(() => new Set())
  const [missedIds, setMissedIds] = useState<Set<string>>(() => new Set())
  const [combo, setCombo] = useState(0)
  const [wrongFlash, setWrongFlash] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => {
      window.clearInterval(id)
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  function tryMatch(wId: string | null, mId: string | null) {
    if (!wId || !mId) return
    if (wId === mId) {
      const next = new Set(matched)
      next.add(wId)
      setMatched(next)
      setCombo((c) => c + 1)
      setPickedWord(null)
      setPickedMeaning(null)
      if (next.size === sample.length) {
        const reviews: ReviewOutcome[] = sample.map((item) => ({
          kind: item.kind,
          id: item.id,
          result: missedIds.has(item.id) ? 'AGAIN' : 'GOOD',
        }))
        const cleanCount = sample.filter((item) => !missedIds.has(item.id)).length
        onFinish(cleanCount, sample.length, reviews)
      }
    } else {
      setCombo(0)
      setMissedIds((prev) => new Set(prev).add(wId))
      setWrongFlash(true)
      if (timerRef.current) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        setWrongFlash(false)
        setPickedWord(null)
        setPickedMeaning(null)
      }, 360)
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/25 pb-3">
        <p className="text-sm font-semibold">Ghép {sample.length} cặp Từ vựng — Nghĩa đúng</p>
        <div className="flex items-center gap-3 text-xs font-bold">
          <span className="inline-flex items-center gap-1 text-warn">
            <Flame className="size-3.5" /> Combo x{combo}
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums text-gold-deep">
            <Timer className="size-3.5" /> {seconds}s
          </span>
          <span className="tabular-nums">{matched.size}/{sample.length} cặp</span>
        </div>
      </div>

      <div className={cn('mt-4 grid gap-4 md:grid-cols-2 transition', wrongFlash && 'animate-pulse')}>
        <div className="space-y-2">
          <p className="text-xs font-bold text-ink-soft uppercase">Từ tiếng Anh</p>
          {leftItems.map((item) => {
            const done = matched.has(item.id)
            const active = pickedWord === item.id
            return (
              <button
                key={item.id}
                type="button"
                disabled={done}
                onClick={() => {
                  setPickedWord(item.id)
                  tryMatch(item.id, pickedMeaning)
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  done
                    ? 'border-success/35 bg-success-soft text-success opacity-65'
                    : active
                      ? 'border-button bg-button text-button-ink shadow-xs'
                      : 'border-gold/30 bg-paper hover:border-button/70',
                )}
              >
                <span className="font-bold">{item.word}</span>
                <span className="text-xs opacity-75">{item.partOfSpeech}</span>
              </button>
            )
          })}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold text-ink-soft uppercase">Nghĩa tiếng Việt</p>
          {rightItems.map((item) => {
            const done = matched.has(item.id)
            const active = pickedMeaning === item.id
            return (
              <button
                key={item.id}
                type="button"
                disabled={done}
                onClick={() => {
                  setPickedMeaning(item.id)
                  tryMatch(pickedWord, item.id)
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  done
                    ? 'border-success/35 bg-success-soft text-success opacity-65'
                    : active
                      ? 'border-button bg-button text-button-ink shadow-xs'
                      : 'border-gold/30 bg-paper hover:border-button/70',
                )}
              >
                <span className="line-clamp-2 font-medium">{item.meaning}</span>
                {done ? <CheckCircle2 className="size-4 shrink-0" /> : null}
              </button>
            )
          })}
        </div>
      </div>
    </Card>
  )
}

function QuizGameBoard({
  words,
  onFinish,
}: {
  words: GameWord[]
  onFinish: (score: number, total: number, reviews: ReviewOutcome[]) => void
}) {
  const questions = useMemo(() => {
    const picked = shuffle(words).slice(0, Math.min(10, words.length))
    return picked.map((target) => {
      const distractors = shuffle(words.filter((w) => w.id !== target.id)).slice(0, 3)
      const options = shuffle([target, ...distractors])
      return { target, options }
    })
  }, [words])

  const [idx, setIdx] = useState(0)
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [reviews, setReviews] = useState<ReviewOutcome[]>([])
  const [score, setScore] = useState(0)
  const timerRef = useRef<number | null>(null)
  const current = questions[idx]!

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  function choose(optionId: string) {
    if (chosenId) return
    setChosenId(optionId)
    const correct = optionId === current.target.id
    const nextScore = correct ? score + 1 : score
    const nextReviews: ReviewOutcome[] = [...reviews, { kind: current.target.kind, id: current.target.id, result: correct ? 'GOOD' : 'AGAIN' }]
    setScore(nextScore)
    setReviews(nextReviews)

    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      if (idx + 1 >= questions.length) {
        onFinish(nextScore, questions.length, nextReviews)
      } else {
        setIdx((i) => i + 1)
        setChosenId(null)
      }
    }, 650)
  }

  return (
    <Card className="mx-auto max-w-2xl p-6">
      <div className="flex items-center justify-between text-xs font-semibold text-ink-soft tabular-nums">
        <span>Câu {idx + 1} / {questions.length}</span>
        <span className="text-gold-deep">Đúng: {score}</span>
      </div>
      <ProgressBar className="mt-2" value={Math.round(((idx + 1) / questions.length) * 100)} />

      <div className="mt-6 text-center">
        <p className="text-xs font-bold tracking-widest text-gold-deep uppercase">{current.target.partOfSpeech}</p>
        <h2 className="serif mt-2 break-words text-3xl text-ink sm:text-4xl">{current.target.word}</h2>
        <BilingualExample example={current.target.example} maskWord={current.target.word} className="mt-3 text-sm" />
      </div>

      <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
        {current.options.map((opt, i) => {
          const picked = chosenId === opt.id
          const isTarget = opt.id === current.target.id
          return (
            <button
              key={opt.id}
              type="button"
              disabled={Boolean(chosenId)}
              onClick={() => choose(opt.id)}
              className={cn(
                'flex items-start gap-2.5 rounded-2xl border p-4 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                chosenId
                  ? isTarget
                    ? 'border-success/45 bg-success-soft text-ink'
                    : picked
                      ? 'border-danger/45 bg-danger-soft text-ink'
                      : 'border-gold/25 bg-paper opacity-60'
                  : 'border-gold/35 bg-paper hover:border-button',
              )}
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-cream text-xs font-bold text-gold-deep">
                {i + 1}
              </span>
              <span>{opt.meaning}</span>
            </button>
          )
        })}
      </div>
    </Card>
  )
}

function SpellGameBoard({
  words,
  onFinish,
}: {
  words: GameWord[]
  onFinish: (score: number, total: number, reviews: ReviewOutcome[]) => void
}) {
  const queue = useMemo(() => shuffle(words).slice(0, Math.min(8, words.length)), [words])
  const [idx, setIdx] = useState(0)
  const [typed, setTyped] = useState('')
  const [hintLevel, setHintLevel] = useState(0)
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null)
  const [score, setScore] = useState(0)
  const [reviews, setReviews] = useState<ReviewOutcome[]>([])
  const timerRef = useRef<number | null>(null)

  const current = queue[idx]!
  const targetClean = current.word.trim()

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  function checkAnswer(e: React.FormEvent) {
    e.preventDefault()
    if (feedback) return
    const ok = typed.trim().toLowerCase() === targetClean.toLowerCase()
    setFeedback(ok ? 'correct' : 'wrong')
    const nextScore = ok ? score + 1 : score
    const nextReviews: ReviewOutcome[] = [...reviews, { kind: current.kind, id: current.id, result: ok ? 'GOOD' : 'AGAIN' }]
    setScore(nextScore)
    setReviews(nextReviews)

    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      if (idx + 1 >= queue.length) {
        onFinish(nextScore, queue.length, nextReviews)
      } else {
        setIdx((i) => i + 1)
        setTyped('')
        setHintLevel(0)
        setFeedback(null)
      }
    }, 950)
  }

  return (
    <Card className="mx-auto max-w-xl p-6">
      <div className="flex items-center justify-between text-xs font-semibold text-ink-soft tabular-nums">
        <span>Chính tả {idx + 1} / {queue.length}</span>
        <span className="text-gold-deep">Đúng: {score}</span>
      </div>
      <ProgressBar className="mt-2" value={Math.round(((idx + 1) / queue.length) * 100)} />

      <div className="mt-6 rounded-2xl bg-paper p-5 text-center">
        <p className="text-xs font-bold tracking-wider text-gold-deep uppercase">{current.partOfSpeech}</p>
        <h2 className="serif mt-2 text-2xl text-ink">{current.meaning}</h2>
        <BilingualExample example={current.example} maskWord={targetClean} className="mt-3 text-sm" />
        {hintLevel > 0 ? (
          <p className="mt-3 font-mono text-sm font-bold tracking-widest text-olive">
            Gợi ý: {targetClean.slice(0, Math.min(targetClean.length, hintLevel * 2))}
            {'_'.repeat(Math.max(0, targetClean.length - hintLevel * 2))} ({targetClean.length} ký tự)
          </p>
        ) : null}
      </div>

      <form onSubmit={checkAnswer} className="mt-5 space-y-3">
        <input
          autoFocus
          value={typed}
          disabled={Boolean(feedback)}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Gõ chính xác từ tiếng Anh…"
          className={cn(
            'h-12 w-full rounded-2xl border-2 px-4 text-center text-lg font-bold outline-none focus:ring-2 focus:ring-button/40',
            feedback === 'correct'
              ? 'border-success/45 bg-success-soft text-ink'
              : feedback === 'wrong'
                ? 'border-danger/45 bg-danger-soft text-ink'
                : 'border-gold/45 bg-cream focus:border-button',
          )}
        />
        {feedback === 'wrong' ? (
          <p className="text-center text-sm font-semibold text-danger">
            Đáp án đúng: <span className="underline">{targetClean}</span>
          </p>
        ) : null}
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="paper" disabled={Boolean(feedback) || hintLevel >= 3} onClick={() => setHintLevel((h) => h + 1)}>
            Gợi ý chữ cái
          </Button>
          <Button type="submit" disabled={Boolean(feedback) || !typed.trim()}>
            Kiểm tra
          </Button>
        </div>
      </form>
    </Card>
  )
}

function MixGameBoard({
  words,
  onFinish,
}: {
  words: GameWord[]
  onFinish: (score: number, total: number, reviews: ReviewOutcome[]) => void
}) {
  const steps = useMemo(() => buildMixSteps(words), [words])
  const totalPoints = useMemo(() => mixTotalPoints(steps), [steps])
  const [stepIdx, setStepIdx] = useState(0)
  const [score, setScore] = useState(0)
  const [reviews, setReviews] = useState<ReviewOutcome[]>([])
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  const step = steps[stepIdx]
  if (!step) return null

  function advance(gain: number, stepReviews: ReviewOutcome[], delayMs: number) {
    const nextScore = score + gain
    const nextReviews = [...reviews, ...stepReviews]
    setScore(nextScore)
    setReviews(nextReviews)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      if (stepIdx + 1 >= steps.length) {
        onFinish(nextScore, totalPoints, nextReviews)
      } else {
        setStepIdx((i) => i + 1)
      }
    }, delayMs)
  }

  const pct = Math.round(((stepIdx + 1) / steps.length) * 100)
  const typeBadge =
    step.type === 'MATCH'
      ? { label: 'Ghép 4 cặp', tone: 'teal' as const }
      : step.type === 'QUIZ'
        ? { label: 'Trắc nghiệm', tone: 'gold' as const }
        : { label: 'Chính tả', tone: 'warn' as const }

  return (
    <Card className="mx-auto max-w-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-ink-soft tabular-nums">
        <div className="flex items-center gap-2">
          <Badge tone={typeBadge.tone}>{typeBadge.label}</Badge>
          <span>Lượt {stepIdx + 1} / {steps.length}</span>
        </div>
        <span className="text-gold-deep">Điểm: {score} / {totalPoints}</span>
      </div>
      <ProgressBar className="mt-2" value={pct} />

      <div className="mt-5">
        {step.type === 'MATCH' ? (
          <MixMatchStep key={step.id} step={step} onDone={(gain, revs) => advance(gain, revs, 300)} />
        ) : step.type === 'QUIZ' ? (
          <MixQuizStep key={step.id} step={step} onDone={(gain, revs) => advance(gain, revs, 650)} />
        ) : (
          <MixSpellStep key={step.id} step={step} onDone={(gain, revs) => advance(gain, revs, 950)} />
        )}
      </div>
    </Card>
  )
}

function MixMatchStep({
  step,
  onDone,
}: {
  step: Extract<MixStep, { type: 'MATCH' }>
  onDone: (gain: number, reviews: ReviewOutcome[]) => void
}) {
  const [leftItems] = useState(() => shuffle(step.pairs))
  const [rightItems] = useState(() => shuffle(step.pairs))
  const [pickedWord, setPickedWord] = useState<string | null>(null)
  const [pickedMeaning, setPickedMeaning] = useState<string | null>(null)
  const [matched, setMatched] = useState<Set<string>>(() => new Set())
  const [missedIds, setMissedIds] = useState<Set<string>>(() => new Set())
  const [wrongFlash, setWrongFlash] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  function tryMatch(wId: string | null, mId: string | null) {
    if (!wId || !mId) return
    if (wId === mId) {
      const next = new Set(matched)
      next.add(wId)
      setMatched(next)
      setPickedWord(null)
      setPickedMeaning(null)
      if (next.size === step.pairs.length) {
        const reviews: ReviewOutcome[] = step.pairs.map((item) => ({
          kind: item.kind,
          id: item.id,
          result: missedIds.has(item.id) ? 'AGAIN' : 'GOOD',
        }))
        const cleanCount = step.pairs.filter((item) => !missedIds.has(item.id)).length
        onDone(cleanCount, reviews)
      }
    } else {
      setMissedIds((prev) => new Set(prev).add(wId))
      setWrongFlash(true)
      if (timerRef.current) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        setWrongFlash(false)
        setPickedWord(null)
        setPickedMeaning(null)
      }, 360)
    }
  }

  return (
    <div className={cn('grid gap-3 md:grid-cols-2 transition', wrongFlash && 'animate-pulse')}>
      <div className="space-y-2">
        <p className="text-xs font-bold text-ink-soft uppercase">Từ tiếng Anh ({matched.size}/{step.pairs.length})</p>
        {leftItems.map((item) => {
          const done = matched.has(item.id)
          const active = pickedWord === item.id
          return (
            <button
              key={item.id}
              type="button"
              disabled={done}
              onClick={() => {
                setPickedWord(item.id)
                tryMatch(item.id, pickedMeaning)
              }}
              className={cn(
                'flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                done
                  ? 'border-success/35 bg-success-soft text-success opacity-65'
                  : active
                    ? 'border-button bg-button text-button-ink shadow-xs'
                    : 'border-gold/30 bg-paper hover:border-button/70',
              )}
            >
              <span className="font-bold">{item.word}</span>
              <span className="text-xs opacity-75">{item.partOfSpeech}</span>
            </button>
          )
        })}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-bold text-ink-soft uppercase">Nghĩa tiếng Việt</p>
        {rightItems.map((item) => {
          const done = matched.has(item.id)
          const active = pickedMeaning === item.id
          return (
            <button
              key={item.id}
              type="button"
              disabled={done}
              onClick={() => {
                setPickedMeaning(item.id)
                tryMatch(pickedWord, item.id)
              }}
              className={cn(
                'flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                done
                  ? 'border-success/35 bg-success-soft text-success opacity-65'
                  : active
                    ? 'border-button bg-button text-button-ink shadow-xs'
                    : 'border-gold/30 bg-paper hover:border-button/70',
              )}
            >
              <span className="line-clamp-2 font-medium">{item.meaning}</span>
              {done ? <CheckCircle2 className="size-4 shrink-0" /> : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function MixQuizStep({
  step,
  onDone,
}: {
  step: Extract<MixStep, { type: 'QUIZ' }>
  onDone: (gain: number, reviews: ReviewOutcome[]) => void
}) {
  const [chosenId, setChosenId] = useState<string | null>(null)
  function choose(optionId: string) {
    if (chosenId) return
    setChosenId(optionId)
    const correct = optionId === step.target.id
    onDone(correct ? 1 : 0, [{ kind: step.target.kind, id: step.target.id, result: correct ? 'GOOD' : 'AGAIN' }])
  }

  return (
    <div>
      <div className="text-center">
        <p className="text-xs font-bold tracking-widest text-gold-deep uppercase">{step.target.partOfSpeech}</p>
        <h2 className="serif mt-2 break-words text-3xl text-ink sm:text-4xl">{step.target.word}</h2>
        <BilingualExample example={step.target.example} maskWord={step.target.word} className="mt-3 text-sm" />
      </div>
      <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
        {step.options.map((opt, i) => {
          const picked = chosenId === opt.id
          const isTarget = opt.id === step.target.id
          return (
            <button
              key={opt.id}
              type="button"
              disabled={Boolean(chosenId)}
              onClick={() => choose(opt.id)}
              className={cn(
                'flex items-start gap-2.5 rounded-2xl border p-4 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                chosenId
                  ? isTarget
                    ? 'border-success/45 bg-success-soft text-ink'
                    : picked
                      ? 'border-danger/45 bg-danger-soft text-ink'
                      : 'border-gold/25 bg-paper opacity-60'
                  : 'border-gold/35 bg-paper hover:border-button',
              )}
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-cream text-xs font-bold text-gold-deep">
                {i + 1}
              </span>
              <span>{opt.meaning}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function MixSpellStep({
  step,
  onDone,
}: {
  step: Extract<MixStep, { type: 'SPELL' }>
  onDone: (gain: number, reviews: ReviewOutcome[]) => void
}) {
  const [typed, setTyped] = useState('')
  const [hintLevel, setHintLevel] = useState(0)
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null)
  const targetClean = step.target.word.trim()

  function checkAnswer(e: React.FormEvent) {
    e.preventDefault()
    if (feedback) return
    const ok = typed.trim().toLowerCase() === targetClean.toLowerCase()
    setFeedback(ok ? 'correct' : 'wrong')
    onDone(ok ? 1 : 0, [{ kind: step.target.kind, id: step.target.id, result: ok ? 'GOOD' : 'AGAIN' }])
  }

  return (
    <div>
      <div className="rounded-2xl bg-paper p-5 text-center">
        <p className="text-xs font-bold tracking-wider text-gold-deep uppercase">{step.target.partOfSpeech}</p>
        <h2 className="serif mt-2 text-2xl text-ink">{step.target.meaning}</h2>
        <BilingualExample example={step.target.example} maskWord={targetClean} className="mt-3 text-sm" />
        {hintLevel > 0 ? (
          <p className="mt-3 font-mono text-sm font-bold tracking-widest text-olive">
            Gợi ý: {targetClean.slice(0, Math.min(targetClean.length, hintLevel * 2))}
            {'_'.repeat(Math.max(0, targetClean.length - hintLevel * 2))} ({targetClean.length} ký tự)
          </p>
        ) : null}
      </div>
      <form onSubmit={checkAnswer} className="mt-5 space-y-3">
        <input
          autoFocus
          value={typed}
          disabled={Boolean(feedback)}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Gõ chính xác từ tiếng Anh…"
          className={cn(
            'h-12 w-full rounded-2xl border-2 px-4 text-center text-lg font-bold outline-none focus:ring-2 focus:ring-button/40',
            feedback === 'correct'
              ? 'border-success/45 bg-success-soft text-ink'
              : feedback === 'wrong'
                ? 'border-danger/45 bg-danger-soft text-ink'
                : 'border-gold/45 bg-cream focus:border-button',
          )}
        />
        {feedback === 'wrong' ? (
          <p className="text-center text-sm font-semibold text-danger">
            Đáp án đúng: <span className="underline">{targetClean}</span>
          </p>
        ) : null}
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="paper" disabled={Boolean(feedback) || hintLevel >= 3} onClick={() => setHintLevel((h) => h + 1)}>
            Gợi ý chữ cái
          </Button>
          <Button type="submit" disabled={Boolean(feedback) || !typed.trim()}>
            Kiểm tra
          </Button>
        </div>
      </form>
    </div>
  )
}
