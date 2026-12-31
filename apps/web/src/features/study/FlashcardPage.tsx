import { Button, buttonClasses } from '@/components/ui/Button'
import { CornerNotice, flashError, flashNotice, type CornerNoticeState } from '@/components/ui/CornerNotice'
import { Card } from '@/components/ui/Primitives'
import { PageLoading } from '@/components/ui/LoadingScreen'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { ApiError } from '@/lib/api'
import { NOTEBOOK_CARD_COLORS, splitBilingualExample, type FlashcardDto, type NotebookCardColor } from '@toeic/shared'
import { Bookmark, BookmarkCheck, Gamepad2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { notebookSavedMessage, useFlashcards, useReviewCard, useSaveNotebookWord } from './study.queries'
import { StudyBackdropToggle } from './StudyBackdropToggle'

export function FlashcardPage() {
  const [params, setParams] = useSearchParams()
  const deck = params.get('deck') === 'notebook' ? 'notebook' : 'catalog'
  const setId = params.get('set') ?? ''
  const unitNumber = Number(params.get('unit'))
  const topicParam = params.get('topic') ?? undefined
  const colorRaw = params.get('color') ?? undefined
  const colorParam = colorRaw && (NOTEBOOK_CARD_COLORS as readonly string[]).includes(colorRaw) ? (colorRaw as NotebookCardColor) : undefined

  const unit = deck === 'catalog' && setId && Number.isInteger(unitNumber) && unitNumber > 0 ? { setId, unit: unitNumber } : undefined
  const notebookFilter =
    deck === 'notebook'
      ? {
          ...(topicParam ? { topic: topicParam } : {}),
          ...(Number.isInteger(unitNumber) && unitNumber > 0 ? { unit: unitNumber } : {}),
          ...(colorParam ? { color: colorParam } : {}),
        }
      : undefined
  const scope = unit
    ? `${unit.setId}:${unit.unit}`
    : `${deck}:${topicParam ?? ''}:${Number.isInteger(unitNumber) ? unitNumber : 0}:${colorParam ?? ''}`

  const query = useFlashcards(deck, unit, notebookFilter)
  const review = useReviewCard()
  const saveToNotebook = useSaveNotebookWord()
  const [cards, setCards] = useState<FlashcardDto[] | null>(null)
  const [loadedScope, setLoadedScope] = useState('')
  const [flipped, setFlipped] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({})
  const [notice, setNotice] = useState<CornerNoticeState | null>(null)

  if (loadedScope !== scope) {
    setLoadedScope(scope)
    setCards(null)
    setFlipped(false)
  }

  useEffect(() => {
    if (!query.data || query.data.deck !== deck || loadedScope !== scope) return
    setCards((current) => current ?? query.data.cards)
  }, [query.data, deck, loadedScope, scope])

  function switchDeck(next: 'catalog' | 'notebook') {
    setCards(null)
    setFlipped(false)
    setParams({ deck: next })
  }

  if (query.error) return <QueryErrorRedirect error={query.error} />
  if (query.isPending || cards === null) return <PageLoading message="Đang mở flashcard…" />

  const card = cards[0]
  const isSaved = Boolean(card && (card.savedInNotebook || savedIds[card.id]))

  async function grade(result: 'AGAIN' | 'GOOD') {
    if (!card) return
    setError(null)
    try {
      await review.mutateAsync({ kind: card.kind, id: card.id, result })
      setFlipped(false)
      setCards((queue) => {
        const [current, ...rest] = queue ?? []
        if (!current) return []
        return result === 'AGAIN' ? [...rest, current] : rest
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không lưu được kết quả ôn.')
    }
  }

  async function handleSaveCard() {
    if (!card || card.kind !== 'CATALOG') return
    try {
      const res = await saveToNotebook.mutateAsync({ vocabEntryId: card.id })
      setSavedIds((prev) => ({ ...prev, [card.id]: true }))
      setNotice(flashNotice(notebookSavedMessage(res)))
    } catch (err) {
      setNotice(flashError(err instanceof ApiError ? err.message : 'Không lưu được vào sổ tay.'))
    }
  }

  const gameHref = unit
    ? `/study/games?source=catalog&set=${encodeURIComponent(unit.setId)}&unit=${unit.unit}`
    : '/study/games?source=notebook'

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <CornerNotice notice={notice} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-gold-deep uppercase">Học tập / Flashcard</p>
          <h1 className="serif mt-2 text-3xl">{query.data?.title || 'Ôn từ vựng'}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <StudyBackdropToggle />
          <Link to={gameHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-olive underline underline-offset-4">
            <Gamepad2 className="size-4" /> Chơi game bộ này
          </Link>
          <Link to={deck === 'notebook' ? '/study/notebook' : '/study'} className="text-sm font-semibold text-gold-deep underline underline-offset-4">
            Quay lại
          </Link>
        </div>
      </div>

      {unit ? null : (
        <div className="flex gap-2">
          <button type="button" aria-pressed={deck === 'catalog'} className={tab(deck === 'catalog')} onClick={() => switchDeck('catalog')}>
            Kho từ
          </button>
          <button type="button" aria-pressed={deck === 'notebook'} className={tab(deck === 'notebook')} onClick={() => switchDeck('notebook')}>
            Sổ tay
          </button>
        </div>
      )}

      <p className="text-sm text-ink-soft">
        {query.data?.dueCount ?? 0} thẻ đến hạn • {query.data?.newCount ?? 0} từ mới • còn {cards.length} thẻ trong lượt này
      </p>
      {error ? <p className="text-sm text-coral">{error}</p> : null}

      {card ? (
        <>
          <div className="space-y-3">
            <button
              type="button"
              aria-pressed={flipped}
              className="block w-full rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
              onClick={() => setFlipped((value) => !value)}
            >
              <Card className="flex min-h-80 flex-col items-center justify-center p-8 text-center sm:p-10">
                {flipped ? (
                  <>
                    <p className="text-sm font-semibold tracking-[0.06em] text-ink-soft uppercase sm:text-base">
                      Nghĩa • {card.partOfSpeech}
                    </p>
                    <p className="serif mt-4 w-full break-words text-3xl leading-snug text-ink sm:text-4xl">{card.meaning}</p>
                    {card.example ? (() => {
                      const parts = splitBilingualExample(card.example)
                      return (
                        <div className="mt-5 w-full max-w-lg space-y-1.5 rounded-xl bg-paper px-5 py-3.5 text-center leading-relaxed">
                          <p className="text-base italic text-ink sm:text-lg">“{parts.english}”</p>
                          {parts.vietnamese ? (
                            <p className="text-sm text-ink-soft sm:text-base">({parts.vietnamese})</p>
                          ) : null}
                        </div>
                      )
                    })() : null}
                  </>
                ) : (
                  <>
                    <p className="text-sm font-semibold tracking-wide text-gold-deep sm:text-base">{card.partOfSpeech}</p>
                    <p className="serif mt-4 w-full max-w-full break-words text-5xl sm:text-6xl">{card.word}</p>
                    {card.topic || card.unit ? (
                      <p className="mt-4 text-sm text-ink-soft">
                        {card.topic ?? ''}{card.unit ? ` · Unit ${card.unit}` : ''}
                      </p>
                    ) : null}
                    <p className="mt-7 text-sm text-ink-soft sm:text-base">Nhấn để lật nghĩa & câu mẫu</p>
                  </>
                )}
              </Card>
            </button>

            {card.kind === 'CATALOG' ? (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant={isSaved ? 'paper' : 'ghost'}
                  disabled={saveToNotebook.isPending || isSaved}
                  onClick={() => void handleSaveCard()}
                  className="text-xs"
                >
                  {isSaved ? (
                    <>
                      <BookmarkCheck className="size-4 text-olive" /> Đã lưu vào Sổ tay cá nhân
                    </>
                  ) : (
                    <>
                      <Bookmark className="size-4 text-gold-deep" /> Lưu từ này vào Sổ tay cá nhân
                    </>
                  )}
                </Button>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Button variant="paper" disabled={review.isPending} onClick={() => void grade('AGAIN')}>
              Chưa nhớ
            </Button>
            <Button disabled={review.isPending} onClick={() => void grade('GOOD')}>
              Đã nhớ
            </Button>
          </div>
        </>
      ) : (
        <Card className="p-8 text-center">
          <h2 className="serif text-2xl">Hết thẻ trong lượt này</h2>
          <p className="mt-2 text-sm text-ink-soft">
            {deck === 'notebook'
              ? 'Từ chưa có nghĩa hoặc không khớp bộ lọc sẽ không hiện. Hãy kiểm tra lại trong sổ tay.'
              : 'Bạn có thể lấy thêm từ mới hoặc chơi Mini-game để ôn phản xạ.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button
              loading={query.isFetching}
              onClick={() => {
                void query.refetch().then((result) => setCards(result.data?.cards ?? []))
              }}
            >
              {query.isFetching ? 'Đang tải…' : 'Lấy thêm thẻ'}
            </Button>
            <Link to={gameHref} className={buttonClasses('paper')}>
              <Gamepad2 className="size-4" /> Chơi game ôn từ
            </Link>
          </div>
        </Card>
      )}
    </div>
  )
}

function tab(active: boolean) {
  return active
    ? 'rounded-full bg-button px-4 py-2 text-sm font-semibold text-button-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
    : 'rounded-full bg-paper-2 px-4 py-2 text-sm font-semibold text-ink transition hover:bg-button-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
}
