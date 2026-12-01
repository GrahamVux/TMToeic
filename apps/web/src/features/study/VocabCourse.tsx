import { Button } from '@/components/ui/Button'
import { CornerNotice, flashError, flashNotice, type CornerNoticeState } from '@/components/ui/CornerNotice'
import { Modal } from '@/components/ui/Modal'
import { Card, ProgressBar } from '@/components/ui/Primitives'
import { PageLoading } from '@/components/ui/LoadingScreen'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { ApiError } from '@/lib/api'
import type { VocabSetCardDto, VocabUnitDto } from '@toeic/shared'
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Gamepad2, ListChecks } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { notebookSavedMessage, useBatchSaveNotebook, useSaveNotebookWord, useVocabCourse, useVocabSearch, useVocabUnitDetail } from './study.queries'
import { StudyBackdropToggle } from './StudyBackdropToggle'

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
  const setsRailRef = useRef<HTMLDivElement>(null)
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
            <UnitCard key={unit.index} set={selected} unit={unit} highlighted={focusUnit === unit.index} />
          ))}
        </div>
        {pages > 1 ? <Pager page={safePage} pages={pages} onPage={setPage} /> : null}
        <WordSearch />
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

function UnitCard({ set, unit, highlighted = false }: { set: VocabSetCardDto; unit: VocabUnitDto; highlighted?: boolean }) {
  const [wordsOpen, setWordsOpen] = useState(false)
  const percent = unit.wordCount === 0 ? 0 : Math.round((unit.learnedCount / unit.wordCount) * 100)
  const status = unit.learnedCount === 0 ? 'Chưa học' : unit.learnedCount === unit.wordCount ? 'Đã học xong' : 'Đang học'
  const action = unit.learnedCount === 0 ? 'Bắt đầu học' : unit.learnedCount === unit.wordCount ? 'Ôn lại' : 'Học tiếp'
  return (
    <>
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
              onClick={() => setWordsOpen(true)}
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
      {wordsOpen ? <UnitWordListModal set={set} unit={unit.index} onClose={() => setWordsOpen(false)} /> : null}
    </>
  )
}

function UnitWordListModal({ set, unit, onClose }: { set: VocabSetCardDto; unit: number; onClose: () => void }) {
  const detail = useVocabUnitDetail(set.id, unit, true)
  const saveOne = useSaveNotebookWord()
  const saveBatch = useBatchSaveNotebook()
  const [notice, setNotice] = useState<CornerNoticeState | null>(null)
  const items = detail.data?.items ?? []
  const unsavedIds = items.filter((w) => !w.savedInNotebook).map((w) => w.id)

  async function saveAll() {
    if (unsavedIds.length === 0) return
    try {
      const res = await saveBatch.mutateAsync(unsavedIds)
      setNotice(flashNotice(`Đã bỏ ${res.added} từ vào Sổ tay cá nhân (tự động gắn Chủ đề “${set.topic}” · Unit ${unit}).`))
    } catch (err) {
      setNotice(flashError(err instanceof ApiError ? err.message : 'Không lưu được cả Unit.'))
    }
  }

  return (
    <Modal title={`${set.title} · Unit ${unit}`} onClose={onClose} wide>
      <CornerNotice notice={notice} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/25 pb-3">
        <p className="text-xs text-ink-soft">
          Chủ đề: <strong className="text-gold-deep">{set.topic}</strong> • {items.length} từ
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="paper"
            className="px-3 py-1.5 text-xs"
            disabled={saveBatch.isPending || unsavedIds.length === 0}
            onClick={() => void saveAll()}
          >
            <Bookmark className="size-3.5 text-gold-deep" />
            {unsavedIds.length === 0 ? 'Đã lưu cả Unit ✓' : `Lưu cả Unit (${unsavedIds.length}) vào sổ tay`}
          </Button>
        </div>
      </div>

      <div className="mt-3 max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
        {detail.isPending ? (
          <p className="py-6 text-center text-sm text-ink-soft">Đang tải danh sách từ…</p>
        ) : detail.error ? (
          <p className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
            Không tải được danh sách từ.
          </p>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-soft">Unit này chưa có từ nào.</p>
        ) : (
          items.map((item) => (
            <div key={item.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-gold/25 bg-paper p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">
                  {item.word} <span className="font-medium text-gold-deep">({item.partOfSpeech})</span>
                </p>
                <p className="mt-0.5 text-sm text-ink">{item.meaning}</p>
                {item.example ? <p className="mt-1 text-xs italic text-ink-soft">“{item.example}”</p> : null}
              </div>
              <button
                type="button"
                disabled={saveOne.isPending || item.savedInNotebook}
                onClick={() => {
                  void saveOne.mutateAsync({ vocabEntryId: item.id }).then(
                    (res) => setNotice(flashNotice(notebookSavedMessage(res))),
                    (err) => setNotice(flashError(err instanceof ApiError ? err.message : 'Không lưu được.')),
                  )
                }}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  item.savedInNotebook ? 'bg-success-soft text-success' : 'bg-button text-button-ink hover:opacity-90'
                }`}
              >
                {item.savedInNotebook ? <BookmarkCheck className="size-3.5" /> : <Bookmark className="size-3.5" />}
                {item.savedInNotebook ? 'Đã trong sổ tay' : 'Lưu vào sổ tay'}
              </button>
            </div>
          ))
        )}
      </div>
    </Modal>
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

function WordSearch() {
  const [draft, setDraft] = useState('')
  const [q, setQ] = useState('')
  const vocab = useVocabSearch(q)
  const save = useSaveNotebookWord()
  const [note, setNote] = useState<string | null>(null)
  return (
    <Card className="mt-6 p-5">
      <h2 className="serif text-2xl">Tìm trong kho từ</h2>
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          setQ(draft.trim())
        }}
      >
        <input className="h-10 min-w-0 flex-1 rounded-xl border border-ink/12 bg-cream px-3 text-sm" value={draft} placeholder="Nhập từ hoặc nghĩa" onChange={(event) => setDraft(event.target.value)} />
        <Button type="submit" variant="navy">Tìm</Button>
      </form>
      {note ? <p className="mt-3 text-sm text-olive">{note}</p> : null}
      {vocab.isFetching ? <p className="mt-3 text-sm text-ink-soft">Đang tìm trong kho từ…</p> : null}
      {vocab.error ? (
        <p className="mt-3 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
          Không tìm được từ vựng. Vui lòng thử lại.
        </p>
      ) : null}
      {q && !vocab.isFetching && !vocab.error && (vocab.data?.items.length ?? 0) === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">Không tìm thấy từ nào khớp “{q}”.</p>
      ) : null}
      <ul className="mt-4 divide-y divide-ink/8">
        {(vocab.data?.items ?? []).map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-semibold">{item.word}</p>
              <p className="text-sm text-ink-soft">{item.partOfSpeech} • {item.meaning}</p>
              {item.set ? <p className="text-xs text-ink-soft">{item.set.topic} · {item.set.title} · Unit {item.set.unit}</p> : null}
            </div>
            <button
              type="button"
              className="min-h-10 rounded-xl px-2 text-sm font-semibold text-gold-deep underline decoration-2 underline-offset-4 transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 disabled:opacity-50"
              disabled={save.isPending}
              onClick={() => {
                void save.mutateAsync({ vocabEntryId: item.id }).then(
                  (result) => setNote(notebookSavedMessage(result)),
                  (error) => setNote(error instanceof ApiError ? error.message : 'Không thêm được.'),
                )
              }}
            >
              Thêm vào sổ tay
            </button>
          </li>
        ))}
      </ul>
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
