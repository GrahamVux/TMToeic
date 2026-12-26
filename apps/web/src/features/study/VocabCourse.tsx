import { Card, ProgressBar } from '@/components/ui/Primitives'
import { InlineLoading, PageLoading, Spinner } from '@/components/ui/LoadingScreen'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import type { VocabSetCardDto, VocabUnitDto } from '@toeic/shared'
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Gamepad2, ListChecks, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { notebookSavedMessage, useBatchSaveNotebook, useSaveNotebookWord, useVocabCourse, useVocabSetWords } from './study.queries'
import { StudyBackdropToggle } from './StudyBackdropToggle'
import { filterVocabItems, normalizePosCategory, type PosFilter, type SavedFilter, type UnitFilter } from './vocab-search-filter'

const PAGE_SIZE = 6

export function VocabNav({ current }: { current: 'learn' | 'progress' | 'mine' | 'games' | 'grammar' }) {
  const items = [
    { id: 'learn', label: 'Học', to: '/study' },
    { id: 'progress', label: 'Tiến độ', to: '/study?view=progress' },
    { id: 'mine', label: 'Từ vựng của tôi', to: '/study/notebook' },
    { id: 'games', label: 'Trò chơi từ vựng', to: '/study/games' },
    { id: 'grammar', label: 'Ngữ pháp', to: '/study?view=grammar' },
  ] as const
  return (
    <div className="flex items-start justify-between gap-2 sm:items-center">
      <div className="ux-scroll flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {items.map((item) => (
          <Link
            key={item.id}
            to={item.to}
            className={
              item.id === current
                ? 'shrink-0 whitespace-nowrap rounded-full bg-button px-4 py-2 text-sm font-semibold text-button-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
                : 'shrink-0 whitespace-nowrap rounded-full border border-ink/10 bg-cream px-4 py-2 text-sm font-semibold text-ink transition hover:border-gold-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
            }
          >
            {item.label}
          </Link>
        ))}
      </div>
      <StudyBackdropToggle />
    </div>
  )
}

/** Scrollable horizontal Unit pill bar with left/right step buttons and quick range slider. */
export function UnitSliderBar({
  units,
  activeUnit,
  onSelectUnit,
  label = 'Chọn nhanh Unit',
}: {
  units: ReadonlyArray<{ index: number; wordCount: number }>
  activeUnit: number | null
  onSelectUnit: (unitIndex: number) => void
  label?: string
}) {
  const railRef = useRef<HTMLDivElement>(null)
  if (units.length === 0) return null
  const foundIdx = units.findIndex((u) => u.index === activeUnit)
  const activeIdx = foundIdx >= 0 ? foundIdx : 0

  function scrollRail(dir: -1 | 1) {
    const el = railRef.current
    if (!el) return
    el.scrollBy({ left: dir * Math.max(180, Math.round(el.clientWidth * 0.65)), behavior: 'smooth' })
  }

  function pickAt(idx: number) {
    const target = units[idx]
    if (!target) return
    onSelectUnit(target.index)
    const btn = railRef.current?.querySelector<HTMLElement>(`[data-unit-idx="${target.index}"]`)
    btn?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          aria-label="Trượt danh sách Unit sang trái"
          onClick={() => scrollRail(-1)}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-gold/35 bg-cream text-ink-soft hover:border-gold-deep hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
        >
          <ChevronLeft className="size-4" />
        </button>
        <div ref={railRef} className="ux-scroll flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1.5">
          {units.map((u) => {
            const active = u.index === (activeUnit ?? units[0]?.index)
            return (
              <button
                key={u.index}
                type="button"
                data-unit-idx={u.index}
                aria-pressed={active}
                onClick={() => onSelectUnit(u.index)}
                className={
                  active
                    ? 'shrink-0 whitespace-nowrap rounded-full bg-button px-3 py-1.5 text-xs font-semibold text-button-ink shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
                    : 'shrink-0 whitespace-nowrap rounded-full border border-gold/30 bg-cream px-3 py-1.5 text-xs font-semibold text-ink-soft hover:border-gold-deep hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'
                }
              >
                Unit {u.index} ({u.wordCount})
              </button>
            )
          })}
        </div>
        <button
          type="button"
          aria-label="Trượt danh sách Unit sang phải"
          onClick={() => scrollRail(1)}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-gold/35 bg-cream text-ink-soft hover:border-gold-deep hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      {units.length > 1 ? (
        <div className="flex items-center gap-3 px-1">
          <span className="shrink-0 text-[11px] font-semibold text-ink-soft">{label}:</span>
          <input
            type="range"
            min={0}
            max={units.length - 1}
            step={1}
            value={activeIdx}
            aria-label={label}
            onChange={(e) => pickAt(Number(e.target.value))}
            className="h-2 min-w-0 flex-1 cursor-pointer accent-[var(--color-button)]"
          />
          <span className="w-16 shrink-0 text-right text-xs font-bold tabular-nums text-gold-deep">
            Unit {units[activeIdx]?.index}
          </span>
        </div>
      ) : null}
    </div>
  )
}

export function VocabCourse({ view }: { view: 'learn' | 'progress' }) {
  const course = useVocabCourse()
  const [selectedId, setSelectedId] = useState('')
  const sets = course.data?.sets ?? []
  const selected = sets.find((set) => set.id === selectedId) ?? sets[0]

  if (course.isPending) return <PageLoading message="Đang tải bộ từ vựng…" />
  if (course.error) return <QueryErrorRedirect error={course.error} />
  if (!selected) {
    return (
      <Card className="p-8">
        <h2 className="serif text-2xl">Chưa có bộ từ vựng</h2>
        <p className="mt-2 max-w-xl text-sm text-ink-soft">Khi giáo viên tải một danh sách Excel và đặt chủ đề cùng tên bộ, bộ từ sẽ hiện ở đây để bạn học theo từng unit.</p>
      </Card>
    )
  }

  return view === 'progress' ? <ProgressBoard sets={sets} /> : <LearnBoard sets={sets} selected={selected} onSelect={setSelectedId} />
}

function LearnBoard({ sets, selected, onSelect }: { sets: VocabSetCardDto[]; selected: VocabSetCardDto; onSelect: (id: string) => void }) {
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('')
  const [focusUnit, setFocusUnit] = useState<number | null>(null)
  const [searchUnit, setSearchUnit] = useState<UnitFilter>('all')
  const [jumpSignal, setJumpSignal] = useState(0)
  const setsRailRef = useRef<HTMLDivElement>(null)
  const wordSearchRef = useRef<HTMLDivElement>(null)
  const query = filter.trim().toLowerCase()
  const visibleSets = query ? sets.filter((set) => `${set.topic} ${set.title}`.toLowerCase().includes(query)) : sets
  const pages = Math.max(1, Math.ceil(selected.units.length / PAGE_SIZE))
  const safePage = Math.min(page, pages)
  const units = selected.units.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const activeUnit = focusUnit && selected.units.some((u) => u.index === focusUnit) ? focusUnit : units[0]?.index ?? null

  function scrollSets(dir: -1 | 1) {
    const el = setsRailRef.current
    if (!el) return
    el.scrollBy({ left: dir * 200, behavior: 'smooth' })
  }

  function jumpToUnit(unitIndex: number) {
    const pos = selected.units.findIndex((u) => u.index === unitIndex)
    if (pos >= 0) setPage(Math.floor(pos / PAGE_SIZE) + 1)
    setFocusUnit(unitIndex)
  }

  function openUnitWords(unitIndex: number) {
    setFocusUnit(unitIndex)
    setSearchUnit(unitIndex)
    setJumpSignal((n) => n + 1)
    requestAnimationFrame(() => {
      wordSearchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[17.5rem_1fr]">
      <Card className="min-w-0 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Bộ từ vựng</h2>
            <p className="mt-0.5 text-sm text-ink-soft">Chọn bộ bạn muốn học</p>
          </div>
          {visibleSets.length > 1 ? (
            <div className="flex items-center gap-1 lg:hidden">
              <button
                type="button"
                aria-label="Trượt bộ từ vựng sang trái"
                onClick={() => scrollSets(-1)}
                className="flex size-8 items-center justify-center rounded-full border border-gold/35 bg-cream text-ink-soft"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Trượt bộ từ vựng sang phải"
                onClick={() => scrollSets(1)}
                className="flex size-8 items-center justify-center rounded-full border border-gold/35 bg-cream text-ink-soft"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          ) : null}
        </div>
        {sets.length > 6 ? (
          <input
            className="mt-3 h-10 w-full rounded-xl border border-ink/12 px-3 text-sm"
            value={filter}
            placeholder="Tìm bộ từ"
            onChange={(event) => setFilter(event.target.value)}
          />
        ) : null}
        <div ref={setsRailRef} className="ux-scroll mt-3 flex gap-3 overflow-x-auto pb-2 lg:max-h-[70vh] lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:pr-1.5">
          {visibleSets.map((set, index) => (
            <SetCard
              key={set.id}
              set={set}
              index={index}
              active={set.id === selected.id}
              onSelect={() => {
                onSelect(set.id)
                setPage(1)
                setFocusUnit(null)
                setSearchUnit('all')
              }}
            />
          ))}
          {visibleSets.length === 0 ? <p className="text-sm text-ink-soft">Không có bộ khớp.</p> : null}
        </div>
      </Card>

      <div className="min-w-0 space-y-4">
        {selected.units.length > 1 ? (
          <Card className="min-w-0 p-3.5">
            <UnitSliderBar units={selected.units} activeUnit={activeUnit} onSelectUnit={jumpToUnit} label="Kéo nhanh tới Unit" />
          </Card>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {units.map((unit) => (
            <UnitCard
              key={unit.index}
              set={selected}
              unit={unit}
              highlighted={focusUnit === unit.index}
              onOpenWords={() => openUnitWords(unit.index)}
            />
          ))}
        </div>
        {pages > 1 ? <Pager page={safePage} pages={pages} onPage={setPage} /> : null}
        <div ref={wordSearchRef} className="scroll-mt-20">
          <WordSearch
            set={selected}
            unitFilter={searchUnit}
            onUnitFilterChange={setSearchUnit}
            jumpSignal={jumpSignal}
          />
        </div>
      </div>
    </div>
  )
}

function SetCard({ set, index, active, onSelect }: { set: VocabSetCardDto; index: number; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`w-44 shrink-0 overflow-hidden rounded-2xl border bg-cream text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 lg:w-full ${active ? 'border-olive shadow-[0_8px_24px_rgba(63,154,134,0.16)]' : 'border-ink/10'}`}
    >
      <div className={`relative h-24 bg-linear-to-br px-3 py-3 ${coverClass(index)}`}>
        <p className="serif text-lg leading-tight text-ink">{set.title}</p>
        {active ? (
          <span className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-olive text-white" aria-hidden>
            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M3 8.5 6.2 12 13 4" />
            </svg>
          </span>
        ) : null}
      </div>
      <div className="px-3 py-2.5">
        <p className="truncate text-sm font-semibold">{set.title}</p>
        <p className="truncate text-xs text-ink-soft">{set.topic}</p>
        <p className="mt-1 text-xs text-ink-soft">
          {set.units.length} tập · {set.wordCount} từ
        </p>
      </div>
    </button>
  )
}

function UnitCard({
  set,
  unit,
  highlighted = false,
  onOpenWords,
}: {
  set: VocabSetCardDto
  unit: VocabUnitDto
  highlighted?: boolean
  onOpenWords: () => void
}) {
  const percent = unit.wordCount === 0 ? 0 : Math.round((unit.learnedCount / unit.wordCount) * 100)
  const status = unit.learnedCount === 0 ? 'Chưa học' : unit.learnedCount === unit.wordCount ? 'Đã học xong' : 'Đang học'
  const action = unit.learnedCount === 0 ? 'Bắt đầu học' : unit.learnedCount === unit.wordCount ? 'Ôn lại' : 'Học tiếp'
  return (
    <Card className={highlighted ? 'overflow-hidden p-0 ring-2 ring-button/60' : 'overflow-hidden p-0'}>
      <div className="flex min-h-28 flex-col items-center justify-between gap-2 bg-linear-to-br from-teal-soft to-paper px-4 py-3.5">
        <p className="line-clamp-2 text-center text-xs font-semibold tracking-[0.06em] text-gold-deep uppercase">{set.title}</p>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-button text-sm font-semibold text-button-ink tabular-nums shadow-xs">
          {String(unit.index).padStart(2, '0')}
        </span>
      </div>
      <div className="px-4 pt-4 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold">Unit {unit.index}</h3>
            <p className="text-sm text-ink-soft">{unit.wordCount} từ</p>
          </div>
          <p className="text-right text-xs text-ink-soft">
            {status}
            <span className="mt-0.5 block text-sm font-semibold text-ink-soft">{percent}%</span>
          </p>
        </div>
        <ProgressBar className="mt-3" value={percent} />
        <Link
          to={`/study/flashcards?deck=catalog&set=${encodeURIComponent(set.id)}&unit=${unit.index}`}
          className="mt-4 flex h-10 items-center justify-center rounded-full bg-button text-sm font-semibold text-button-ink transition hover:bg-button-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
        >
          {action}
          <span aria-hidden> ›</span>
        </Link>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpenWords}
            className="flex min-h-10 items-center justify-center gap-1 rounded-full bg-paper-2 px-2 text-xs font-semibold text-ink transition hover:bg-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
          >
            <ListChecks className="size-3.5 text-gold-deep" /> Danh sách từ
          </button>
          <Link
            to={`/study/games?source=catalog&set=${encodeURIComponent(set.id)}&unit=${unit.index}`}
            className="flex min-h-10 items-center justify-center gap-1 rounded-full bg-teal-soft px-2 text-xs font-semibold text-gold-deep transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
          >
            <Gamepad2 className="size-3.5" /> Chơi game
          </Link>
        </div>
      </div>
    </Card>
  )
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  return (
    <div className="mt-5 flex items-center justify-center gap-2">
      <button type="button" className="h-10 w-10 rounded-full border border-ink/10 bg-cream text-ink transition hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:opacity-40" disabled={page === 1} onClick={() => onPage(page - 1)} aria-label="Trang trước">
        ‹
      </button>
      {pageWindow(page, pages).map((number) => (
        <button key={number} type="button" className={number === page ? 'h-10 w-10 rounded-full bg-button text-sm font-semibold text-button-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50' : 'h-10 w-10 rounded-full border border-ink/10 bg-cream text-sm font-semibold text-ink transition hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50'} onClick={() => onPage(number)}>
          {number}
        </button>
      ))}
      <button type="button" className="h-10 w-10 rounded-full border border-ink/10 bg-cream text-ink transition hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:opacity-40" disabled={page === pages} onClick={() => onPage(page + 1)} aria-label="Trang sau">
        ›
      </button>
    </div>
  )
}

function ProgressBoard({ sets }: { sets: VocabSetCardDto[] }) {
  const learned = sets.reduce((sum, set) => sum + set.learnedCount, 0)
  const total = sets.reduce((sum, set) => sum + set.wordCount, 0)
  const percent = total === 0 ? 0 : Math.round((learned / total) * 100)
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <p className="text-sm text-ink-soft">Đã học {learned}/{total} từ · {percent}%</p>
        <ProgressBar className="mt-3" value={percent} />
      </Card>
      <div className="grid gap-3">
        {sets.map((set) => {
          const done = set.wordCount === 0 ? 0 : Math.round((set.learnedCount / set.wordCount) * 100)
          const finishedUnits = set.units.filter((unit) => unit.wordCount > 0 && unit.learnedCount === unit.wordCount).length
          return (
            <Card key={set.id} className="p-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{set.title}</h3>
                  <p className="text-sm text-ink-soft">
                    {set.topic} · {finishedUnits}/{set.units.length} tập · {set.learnedCount}/{set.wordCount} từ
                  </p>
                </div>
                <p className="text-sm font-semibold text-ink-soft">{done}%</p>
              </div>
              <ProgressBar className="mt-3" value={done} />
            </Card>
          )
        })}
      </div>
    </div>
  )
}

function posBadgeClass(pos: string) {
  const kind = normalizePosCategory(pos)
  if (kind === 'noun') return 'border-gold/50 bg-paper-2 text-ink-soft'
  if (kind === 'verb') return 'border-button/30 bg-teal-soft text-gold-deep'
  if (kind === 'adjective') return 'border-warn/30 bg-warn-soft text-warn'
  if (kind === 'adverb') return 'border-olive/30 bg-success-soft text-olive'
  return 'border-ink/15 bg-paper-2 text-ink-soft'
}

const POS_CHIPS: ReadonlyArray<{ id: Exclude<PosFilter, 'all'>; label: string }> = [
  { id: 'noun', label: 'Noun' },
  { id: 'verb', label: 'Verb' },
  { id: 'adjective', label: 'Adjective' },
  { id: 'adverb', label: 'Adverb' },
]

function WordSearch({
  set,
  unitFilter,
  onUnitFilterChange,
  jumpSignal,
}: {
  set: VocabSetCardDto
  unitFilter: UnitFilter
  onUnitFilterChange: (unit: UnitFilter) => void
  jumpSignal: number
}) {
  const vocab = useVocabSetWords(set.id)
  const saveOne = useSaveNotebookWord()
  const saveBatch = useBatchSaveNotebook()
  const [query, setQuery] = useState('')
  const [posFilter, setPosFilter] = useState<PosFilter>('all')
  const [savedFilter, setSavedFilter] = useState<SavedFilter>('all')
  const [savingId, setSavingId] = useState<string | null>(null)
  const [visibleLimit, setVisibleLimit] = useState(80)
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null)
  const [highlighted, setHighlighted] = useState(false)

  const listScrollRef = useRef<HTMLDivElement>(null)
  const unitRailRef = useRef<HTMLDivElement>(null)
  const toastTimerRef = useRef<number | null>(null)

  const allItems = useMemo(() => vocab.data?.items ?? [], [vocab.data?.items])
  const filtered = useMemo(
    () => filterVocabItems(allItems, { query, unit: unitFilter, pos: posFilter, saved: savedFilter }),
    [allItems, query, unitFilter, posFilter, savedFilter],
  )
  useEffect(() => {
    setVisibleLimit(80)
  }, [set.id, query, unitFilter, posFilter, savedFilter])
  const shownItems = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit])
  const savedCount = useMemo(() => allItems.filter((item) => item.savedInNotebook).length, [allItems])
  const unsavedUnitIds = useMemo(
    () =>
      unitFilter === 'all'
        ? []
        : allItems.filter((item) => item.set?.unit === unitFilter && !item.savedInNotebook).map((item) => item.id),
    [allItems, unitFilter],
  )

  function showToast(text: string, tone: 'ok' | 'err' = 'ok') {
    setToast({ text, tone })
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400)
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (jumpSignal === 0) return
    setQuery('')
    setPosFilter('all')
    setSavedFilter('all')
    listScrollRef.current?.scrollTo({ top: 0 })

    // Center the active unit chip horizontally without calling chip.scrollIntoView()
    // so the browser does not cancel the page-level smooth scroll to WordSearch.
    const rail = unitRailRef.current
    if (rail && unitFilter !== 'all') {
      const chip = rail.querySelector<HTMLElement>(`[data-search-unit="${unitFilter}"]`)
      if (chip) {
        const left = chip.offsetLeft - rail.clientWidth / 2 + chip.clientWidth / 2
        rail.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
      }
    }

    setHighlighted(true)
    const timer = window.setTimeout(() => setHighlighted(false), 1400)
    return () => window.clearTimeout(timer)
  }, [jumpSignal, unitFilter])

  function selectUnit(next: UnitFilter) {
    onUnitFilterChange(next)
    listScrollRef.current?.scrollTo({ top: 0 })
  }

  function resetFilters() {
    setQuery('')
    setPosFilter('all')
    setSavedFilter('all')
    onUnitFilterChange('all')
    listScrollRef.current?.scrollTo({ top: 0 })
  }

  async function handleSaveBatch() {
    if (unsavedUnitIds.length === 0 || unitFilter === 'all') return
    try {
      const res = await saveBatch.mutateAsync(unsavedUnitIds)
      showToast(`Đã lưu ${res.added} từ Unit ${unitFilter} vào sổ tay`)
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Không lưu được cả Unit.', 'err')
    }
  }

  const totalCount = vocab.data?.total ?? set.wordCount
  const hasActiveFilter = Boolean(query.trim()) || unitFilter !== 'all' || posFilter !== 'all' || savedFilter !== 'all'

  return (
    <Card className={cn('relative mt-6 overflow-hidden p-0 transition-shadow duration-500', highlighted && 'ring-2 ring-button/60')}>
      {/* Floating Toast inside card bottom-right so layout never shifts */}
      <div
        role="status"
        aria-live="polite"
        className={cn(
          'pointer-events-none absolute right-4 bottom-12 z-20 flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold shadow-lg transition-all duration-200',
          toast?.tone === 'err' ? 'bg-danger-fill text-white' : 'bg-button text-button-ink',
          toast ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
        )}
      >
        {toast ? <span>{toast.text}</span> : null}
      </div>

      {/* Fixed Header */}
      <div className="space-y-3 border-b border-gold/35 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="serif text-xl sm:text-2xl">Tìm trong kho từ</h2>
            <span className="inline-flex items-center rounded-full border border-gold/45 bg-paper-2 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink-soft">
              {filtered.length} từ hiển thị / {totalCount} từ
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {unitFilter !== 'all' && unsavedUnitIds.length > 0 ? (
              <button
                type="button"
                disabled={saveBatch.isPending}
                onClick={() => void handleSaveBatch()}
                className="inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-paper-2 px-3 py-1 text-xs font-semibold text-ink transition hover:bg-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:opacity-50"
              >
                {saveBatch.isPending ? <Spinner size="xs" /> : <Bookmark className="size-3.5 text-gold-deep" />}
                {saveBatch.isPending ? 'Đang lưu…' : `Lưu cả Unit ${unitFilter} (${unsavedUnitIds.length})`}
              </button>
            ) : null}
            <span className="text-xs text-ink-soft">
              Đã lưu: <strong className="tabular-nums text-ink">{savedCount}</strong>
            </span>
          </div>
        </div>

        {/* Instant Search Input */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 size-4 text-ink-soft" aria-hidden="true" />
          <input
            type="text"
            aria-label="Nhập từ hoặc nghĩa"
            value={query}
            placeholder="Nhập từ tiếng Anh hoặc nghĩa tiếng Việt (VD: hợp đồng, adjourn…)"
            onChange={(event) => {
              setQuery(event.target.value)
              listScrollRef.current?.scrollTo({ top: 0 })
            }}
            className="h-10 w-full rounded-xl border border-ink/12 bg-paper pl-10 pr-9 text-sm text-ink placeholder:text-ink-soft/65 outline-none transition focus:border-button focus:ring-2 focus:ring-button/25"
          />
          {query ? (
            <button
              type="button"
              aria-label="Xóa từ khóa tìm kiếm"
              onClick={() => {
                setQuery('')
                listScrollRef.current?.scrollTo({ top: 0 })
              }}
              className="absolute right-2 flex size-6 items-center justify-center rounded-full text-ink-soft hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        {/* Unit Filter Strip */}
        {set.units.length > 0 ? (
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-xs font-semibold text-ink-soft">Unit:</span>
            <div ref={unitRailRef} className="ux-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Lọc theo Unit">
              <button
                type="button"
                role="tab"
                aria-selected={unitFilter === 'all'}
                onClick={() => selectUnit('all')}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  unitFilter === 'all'
                    ? 'bg-button text-button-ink'
                    : 'border border-gold/40 bg-paper text-ink-soft hover:text-ink',
                )}
              >
                Tất cả Unit ({set.wordCount})
              </button>
              {set.units.map((u) => {
                const active = unitFilter === u.index
                return (
                  <button
                    key={u.index}
                    type="button"
                    role="tab"
                    data-search-unit={u.index}
                    aria-selected={active}
                    onClick={() => selectUnit(active ? 'all' : u.index)}
                    className={cn(
                      'shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                      active
                        ? 'bg-button text-button-ink'
                        : 'border border-gold/40 bg-paper text-ink-soft hover:text-ink',
                    )}
                  >
                    Unit {u.index} ({u.wordCount})
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {/* Part-of-Speech & Saved Status Chips */}
        <div className="ux-scroll flex items-center gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Lọc theo loại từ và trạng thái lưu">
          <button
            type="button"
            aria-pressed={posFilter === 'all' && savedFilter === 'all'}
            onClick={() => {
              setPosFilter('all')
              setSavedFilter('all')
            }}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
              posFilter === 'all' && savedFilter === 'all'
                ? 'bg-button text-button-ink'
                : 'border border-gold/40 bg-paper text-ink-soft hover:text-ink',
            )}
          >
            Tất cả
          </button>
          {POS_CHIPS.map((chip) => {
            const active = posFilter === chip.id
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPosFilter(active ? 'all' : chip.id)}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  active
                    ? 'bg-button text-button-ink'
                    : 'border border-gold/40 bg-paper text-ink-soft hover:text-ink',
                )}
              >
                {chip.label}
              </button>
            )
          })}
          <span className="mx-1 h-4 w-px shrink-0 bg-gold/45" aria-hidden="true" />
          {(
            [
              ['unsaved', 'Chưa lưu'],
              ['saved', 'Đã lưu'],
            ] as const
          ).map(([id, label]) => {
            const active = savedFilter === id
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setSavedFilter(active ? 'all' : id)}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                  active
                    ? 'bg-button text-button-ink'
                    : 'border border-gold/40 bg-paper text-ink-soft hover:text-ink',
                )}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Fixed-height Internal Scroll Area (Mẫu A) */}
      <div
        ref={listScrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          if (visibleLimit < filtered.length && el.scrollTop + el.clientHeight >= el.scrollHeight - 240) {
            setVisibleLimit((prev) => Math.min(filtered.length, prev + 80))
          }
        }}
        className="ux-scroll h-[440px] overflow-y-auto px-4 py-3 sm:px-5"
      >
        {vocab.isPending ? (
          <div className="flex h-full items-center justify-center">
            <InlineLoading message="Đang tải kho từ vựng…" />
          </div>
        ) : vocab.error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
              Không tải được danh sách từ vựng. Vui lòng thử lại.
            </p>
            <button
              type="button"
              onClick={() => void vocab.refetch()}
              className="rounded-full border border-gold/45 bg-paper px-4 py-1.5 text-xs font-semibold text-ink hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
            >
              Thử lại
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-3 flex size-11 items-center justify-center rounded-full border border-gold/40 bg-paper-2 text-ink-soft">
              <Search className="size-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-ink">Không tìm thấy từ vựng phù hợp</p>
            <p className="mt-1 text-xs text-ink-soft">Thử từ khóa khác hoặc đặt lại bộ lọc đang chọn.</p>
            {hasActiveFilter ? (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 rounded-full border border-gold/45 bg-paper px-4 py-1.5 text-xs font-semibold text-ink hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
              >
                Xóa bộ lọc
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-gold/25">
            {shownItems.map((item) => {
              const saved = Boolean(item.savedInNotebook)
              const busy = savingId === item.id
              return (
                <li key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold tracking-tight text-ink">{item.word}</span>
                      <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold', posBadgeClass(item.partOfSpeech))}>
                        {item.partOfSpeech}
                      </span>
                      {item.set ? (
                        <span className="inline-flex items-center rounded-full border border-gold/40 bg-paper px-2 py-0.5 text-xs font-medium text-ink-soft">
                          Unit {item.set.unit}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-ink">{item.meaning}</p>
                    {item.example ? <p className="text-xs italic text-ink-soft/85">“{item.example}”</p> : null}
                  </div>
                  <button
                    type="button"
                    aria-pressed={saved}
                    disabled={busy}
                    onClick={() => {
                      if (saved) {
                        showToast(`“${item.word}” đã có trong sổ tay`)
                        return
                      }
                      setSavingId(item.id)
                      void saveOne
                        .mutateAsync({ vocabEntryId: item.id })
                        .then(
                          (result) => showToast(notebookSavedMessage(result)),
                          (error) => showToast(error instanceof ApiError ? error.message : 'Không thêm được.', 'err'),
                        )
                        .finally(() => setSavingId((cur) => (cur === item.id ? null : cur)))
                    }}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:opacity-50',
                      saved
                        ? 'border-success/30 bg-success-soft text-success'
                        : 'border-gold/45 bg-paper text-ink hover:border-button hover:text-gold-deep',
                    )}
                  >
                    {busy ? <Spinner size="xs" /> : saved ? <BookmarkCheck className="size-3.5" /> : <Bookmark className="size-3.5" />}
                    <span>{busy ? 'Đang lưu…' : saved ? 'Đã lưu ✓' : 'Lưu sổ tay'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* Thin Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gold/25 bg-paper/60 px-4 py-2.5 text-xs text-ink-soft sm:px-5">
        <span>
          {set.topic} · {set.title}
          {unitFilter !== 'all' ? ` · Unit ${unitFilter}` : ''}
        </span>
        <span>Cuộn bên trong khung để xem danh sách</span>
      </div>
    </Card>
  )
}

function pageWindow(page: number, pages: number) {
  const start = Math.max(1, Math.min(page - 2, pages - 4))
  return Array.from({ length: Math.min(5, pages) }, (_, index) => start + index)
}

function coverClass(index: number) {
  return [
    'from-[#d9f3ea] to-[#f4fbf8] dark:from-teal-950/60 dark:to-slate-900',
    'from-[#d7eef6] to-[#f4fbfd] dark:from-sky-950/60 dark:to-slate-900',
    'from-[#e5f4d4] to-[#f7fbf2] dark:from-emerald-950/60 dark:to-slate-900',
    'from-[#e7f1ea] to-[#f6fbf8] dark:from-slate-800 dark:to-slate-900',
  ][index % 4]
}

export function studyView(params: URLSearchParams): 'learn' | 'progress' | 'grammar' {
  const view = params.get('view')
  if (view === 'progress' || view === 'grammar') return view
  return 'learn'
}

export function useStudyView() {
  const [params] = useSearchParams()
  return studyView(params)
}
