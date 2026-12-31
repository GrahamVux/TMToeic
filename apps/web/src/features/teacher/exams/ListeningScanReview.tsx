import { Button } from '@/components/ui/Button'
import { FilePick } from '@/components/ui/FilePick'
import { Modal } from '@/components/ui/Modal'
import { Card, Input } from '@/components/ui/Primitives'
import { partName } from '@/features/exams/exams.queries'
import { cn } from '@/lib/cn'
import { PART_SEED, type ListeningScanInput } from '@toeic/shared'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import {
  listeningScanImageTargets,
  listeningScanProblems,
  listeningScanWarnings,
  scanGroupAnchorId,
  scanQuestionAnchorId,
  type ListeningScanImageTarget,
} from './listening-scan.utils'

type Draft = ListeningScanInput

const DEEP_SCROLL_PX = 480

function shortPart(code: string) {
  return partName(code).split(' — ')[0]
}

function partAnchorId(code: string) {
  return `scan-part-${code}`
}

function partCodesOf(draft: Draft) {
  const order = new Map(PART_SEED.map((part, index) => [part.code, index]))
  const codes = new Set<string>()
  for (const group of draft.groups) codes.add(group.partCode)
  for (const question of draft.questions) codes.add(question.partCode)
  return [...codes].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99))
}

function ReviewDock({
  parts,
  imageTargets,
  active,
  activeImage,
  busy,
  canSave,
  stale,
  showTop,
  pos,
  dockRef,
  onJump,
  onJumpImage,
  onRecut,
  onSave,
  onRequestDiscard,
  onTop,
}: {
  parts: string[]
  imageTargets: ListeningScanImageTarget[]
  active: string | null
  activeImage: string | null
  busy: boolean
  canSave: boolean
  stale: boolean
  showTop: boolean
  pos: { top: number; left: number; width: number }
  dockRef: RefObject<HTMLElement | null>
  onJump: (code: string) => void
  onJumpImage: (target: ListeningScanImageTarget) => void
  onRecut: () => void
  onSave: () => void
  onRequestDiscard: () => void
  onTop: () => void
}) {
  const imageGroups: Array<{ partCode: string; items: ListeningScanImageTarget[] }> = []
  for (const item of imageTargets) {
    const existing = imageGroups.find((group) => group.partCode === item.partCode)
    if (existing) existing.items.push(item)
    else imageGroups.push({ partCode: item.partCode, items: [item] })
  }

  return (
    <aside
      ref={dockRef}
      className="sticky top-[4.5rem] z-20 flex flex-col gap-2 md:fixed md:top-[var(--dock-top)] md:left-[var(--dock-left)] md:w-[var(--dock-width)] md:max-h-[calc(100vh-5.5rem)] md:gap-2.5"
      style={{ '--dock-top': `${pos.top}px`, '--dock-left': `${pos.left}px`, '--dock-width': `${pos.width}px` } as CSSProperties}
    >
      <nav
        className="flex shrink-0 flex-row flex-wrap items-center gap-1.5 rounded-2xl border border-gold/40 bg-cream/95 p-2 shadow-[0_12px_32px_rgba(30,51,60,0.14)] backdrop-blur-md md:flex-col md:flex-nowrap md:items-stretch"
        aria-label="Đến từng part"
      >
        <p className="w-full px-1 pb-0.5 text-[13px] font-semibold tracking-[0.06em] text-gold-deep uppercase md:pb-1">Đến part</p>
        {parts.map((code) => (
          <button
            key={code}
            type="button"
            aria-current={active === code ? 'true' : undefined}
            className={cn(
              'min-h-10 rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 sm:text-sm',
              active === code ? 'bg-button text-button-ink' : 'text-ink-soft hover:bg-teal-soft',
            )}
            onClick={() => onJump(code)}
          >
            {shortPart(code)}
          </button>
        ))}
        {stale ? (
          <Button type="button" variant="paper" className="mt-0 w-auto px-3 py-1.5 text-xs sm:text-sm md:mt-1 md:w-full" loading={busy} onClick={onRecut}>
            {busy ? 'Đang cắt…' : 'Cắt lại ảnh'}
          </Button>
        ) : null}
        <Button type="button" className="mt-0 w-auto px-3 py-1.5 text-xs sm:text-sm md:mt-1 md:w-full" loading={busy} disabled={!canSave} onClick={onSave}>
          {busy ? 'Đang lưu…' : 'Lưu nhanh'}
        </Button>
        <button
          type="button"
          disabled={busy}
          onClick={onRequestDiscard}
          className="inline-flex min-h-9 w-auto items-center justify-center rounded-full border border-danger/35 bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger transition hover:bg-danger-fill hover:text-white active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/45 disabled:pointer-events-none disabled:opacity-50 sm:text-sm md:w-full"
        >
          Hủy Đề
        </button>
        {showTop ? (
          <button
            type="button"
            className="min-h-10 rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold text-ink-soft hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50 sm:text-sm"
            onClick={onTop}
          >
            Lên đầu
          </button>
        ) : null}
      </nav>

      <nav
        className="ux-scroll flex min-h-0 flex-1 flex-row items-center gap-1.5 overflow-x-auto rounded-2xl border border-gold/40 bg-cream/95 p-2 shadow-[0_12px_32px_rgba(30,51,60,0.14)] backdrop-blur-md md:flex-col md:items-stretch md:overflow-x-visible md:overflow-y-auto"
        aria-label="Truy vấn nhanh phần có hình ảnh"
      >
        <div className="flex shrink-0 items-center justify-between gap-1 px-1 pb-0.5 md:w-full md:pb-1">
          <p className="text-[13px] font-semibold tracking-[0.06em] text-gold-deep uppercase">Chỉnh ảnh</p>
          <span className="rounded-full bg-paper-2 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-ink-soft">
            {imageTargets.length}
          </span>
        </div>
        {imageTargets.length === 0 ? (
          <p className="px-1 py-0.5 text-xs text-ink-soft">Chưa có khung ảnh</p>
        ) : (
          <>
            <div className="flex shrink-0 items-center gap-1 md:hidden">
              {imageTargets.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  title={item.title}
                  aria-current={activeImage === item.anchorId ? 'true' : undefined}
                  className={cn(
                    'min-h-8 shrink-0 rounded-lg px-2 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                    activeImage === item.anchorId
                      ? 'bg-button text-button-ink'
                      : item.hasCrop
                        ? 'bg-paper/80 text-ink-soft hover:bg-teal-soft'
                        : 'border border-warn/40 bg-warn-soft text-warn hover:bg-warn/20',
                  )}
                  onClick={() => onJumpImage(item)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="hidden md:flex md:flex-col md:gap-2">
              {imageGroups.map((group) => (
                <div key={group.partCode} className="space-y-1">
                  <p className="px-1 text-[11px] font-semibold tracking-wide text-ink-soft/75 uppercase">{shortPart(group.partCode)}</p>
                  <div className="grid grid-cols-2 gap-1">
                    {group.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        title={item.title}
                        aria-current={activeImage === item.anchorId ? 'true' : undefined}
                        className={cn(
                          'min-h-8 rounded-lg px-2 py-1 text-center text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                          item.label.length > 8 ? 'col-span-2 truncate' : '',
                          activeImage === item.anchorId
                            ? 'bg-button text-button-ink'
                            : item.hasCrop
                              ? 'bg-paper/80 text-ink-soft hover:bg-teal-soft'
                              : 'border border-warn/40 bg-warn-soft text-warn hover:bg-warn/20',
                        )}
                        onClick={() => onJumpImage(item)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </nav>
    </aside>
  )
}

function numberValue(value: string, fallback: number) {
  const next = Number(value)
  return Number.isFinite(next) ? next : fallback
}

type Box = [number, number, number, number]
type DragMode = 'move' | 'draw' | 'n' | 's' | 'e' | 'w'

function clampScale(value: number) {
  return Math.max(0, Math.min(1000, Math.round(value)))
}

function orderBox(box: Box): Box {
  let [ymin, xmin, ymax, xmax] = box.map(clampScale) as Box
  if (ymax < ymin) [ymin, ymax] = [ymax, ymin]
  if (xmax < xmin) [xmin, xmax] = [xmax, xmin]
  if (ymax - ymin < 20) ymax = Math.min(1000, ymin + 20)
  if (xmax - xmin < 20) xmax = Math.min(1000, xmin + 20)
  return [ymin, xmin, ymax, xmax]
}

function PageCropper({ pageImage, box, onBox }: { pageImage: string; box: Box; onBox: (next: Box) => void }) {
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ mode: DragMode; x: number; y: number; box: Box } | null>(null)
  const [ymin, xmin, ymax, xmax] = box

  function at(event: ReactPointerEvent) {
    const rect = frame.current?.getBoundingClientRect()
    if (!rect || rect.width < 1 || rect.height < 1) return { x: 0, y: 0 }
    return {
      x: clampScale(((event.clientX - rect.left) / rect.width) * 1000),
      y: clampScale(((event.clientY - rect.top) / rect.height) * 1000),
    }
  }

  function begin(event: ReactPointerEvent, mode: DragMode) {
    event.preventDefault()
    event.stopPropagation()
    frame.current?.setPointerCapture(event.pointerId)
    const point = at(event)
    const origin = mode === 'draw' ? orderBox([point.y, point.x, point.y + 20, point.x + 20]) : box
    if (mode === 'draw') onBox(origin)
    drag.current = { mode, x: point.x, y: point.y, box: origin }
  }

  function move(event: ReactPointerEvent) {
    const current = drag.current
    if (!current) return
    const point = at(event)
    if (current.mode === 'move') {
      const dx = point.x - current.x
      const dy = point.y - current.y
      const [top, left, bottom, right] = current.box
      const height = bottom - top
      const width = right - left
      let nextTop = top + dy
      let nextLeft = left + dx
      if (nextTop < 0) nextTop = 0
      if (nextLeft < 0) nextLeft = 0
      if (nextTop + height > 1000) nextTop = 1000 - height
      if (nextLeft + width > 1000) nextLeft = 1000 - width
      onBox([Math.round(nextTop), Math.round(nextLeft), Math.round(nextTop + height), Math.round(nextLeft + width)])
      return
    }
    const [top, left, bottom, right] = current.box
    const next: Box = [top, left, bottom, right]
    if (current.mode === 'draw' || current.mode === 's') next[2] = point.y
    if (current.mode === 'draw' || current.mode === 'e') next[3] = point.x
    if (current.mode === 'n') next[0] = point.y
    if (current.mode === 'w') next[1] = point.x
    onBox(orderBox(next))
  }

  return (
    <div
      ref={frame}
      className="relative touch-none overflow-hidden rounded-xl border border-ink/10 bg-cream"
      onPointerDown={(event) => begin(event, 'draw')}
      onPointerMove={move}
      onPointerUp={() => {
        drag.current = null
      }}
    >
      <img src={`data:image/jpeg;base64,${pageImage}`} alt="Trang PDF" draggable={false} className="block h-auto w-full select-none" />
      <div
        className="absolute border-2 border-button bg-button/25"
        style={{ top: `${ymin / 10}%`, left: `${xmin / 10}%`, width: `${(xmax - xmin) / 10}%`, height: `${(ymax - ymin) / 10}%` }}
        onPointerDown={(event) => begin(event, 'move')}
      >
        {(['n', 's', 'e', 'w'] as const).map((edge) => (
          <span
            key={edge}
            className={cn(
              'absolute flex items-center justify-center',
              edge === 'n' && 'inset-x-0 -top-2 h-4 cursor-ns-resize',
              edge === 's' && 'inset-x-0 -bottom-2 h-4 cursor-ns-resize',
              edge === 'w' && 'inset-y-0 -left-2 w-4 cursor-ew-resize',
              edge === 'e' && 'inset-y-0 -right-2 w-4 cursor-ew-resize',
            )}
            onPointerDown={(event) => begin(event, edge)}
          >
            <span className={cn('rounded-full bg-button', edge === 'n' || edge === 's' ? 'h-1 w-full' : 'h-full w-1')} />
          </span>
        ))}
      </div>
    </div>
  )
}

function CropEditor({
  crop,
  image,
  pageImage,
  pageCount,
  onChange,
}: {
  crop: Draft['crops'][number]
  image: string | undefined
  pageImage: string | undefined
  pageCount: number
  onChange: (next: Draft['crops'][number]) => void
}) {
  const [ymin, xmin, ymax, xmax] = crop.box
  function setBox(index: 0 | 1 | 2 | 3, value: string) {
    const box = [...crop.box] as Box
    box[index] = numberValue(value, box[index])
    onChange({ ...crop, manual: true, box })
  }
  const pageOutOfRange = pageCount > 0 && crop.page > pageCount
  return (
    <div className="mt-3 space-y-3">
      {pageImage ? (
        <>
          <p className="text-xs text-ink-soft">Trang {crop.page}/{pageCount}. Kéo giữa khung để dời, kéo cạnh để đổi cỡ, hoặc kéo trên chỗ trống để vẽ khung mới.</p>
          <PageCropper pageImage={pageImage} box={crop.box} onBox={(box) => onChange({ ...crop, manual: true, box })} />
        </>
      ) : (
        <p className="text-sm text-coral">
          {pageOutOfRange
            ? `Trang ${crop.page} vượt quá số trang của PDF (${pageCount} trang). Hãy đổi lại Trang PDF bên dưới.`
            : `Không tìm thấy ảnh của trang ${crop.page}.`}
        </p>
      )}
      {image ? <img src={`data:image/jpeg;base64,${image}`} alt={crop.file} className="h-auto w-full rounded-xl border border-ink/10 bg-cream" /> : <p className="text-sm text-coral">Chưa có ảnh cho {crop.file}. Bấm “Cắt lại ảnh” sau khi chỉnh trang/khung.</p>}
      <div className="grid gap-2 sm:grid-cols-6">
        <label className="text-xs font-medium">
          Trang PDF {pageCount > 0 ? `(1–${pageCount})` : ''}
          <Input className="mt-1" type="number" min={1} max={pageCount || 80} value={crop.page} onChange={(e) => onChange({ ...crop, manual: true, page: Math.max(1, Math.min(pageCount || 80, numberValue(e.target.value, crop.page))) })} />
        </label>
        <label className="text-xs font-medium">
          Loại
          <select
            className="mt-1 h-10 w-full rounded-xl border border-ink/12 bg-cream px-2 text-sm"
            value={crop.kind ?? 'photo'}
            onChange={(e) => onChange({ ...crop, kind: e.target.value === 'graphic' ? 'graphic' : 'photo' })}
          >
            <option value="photo">Ảnh</option>
            <option value="graphic">Biểu đồ</option>
          </select>
        </label>
        {(
          [
            ['Trên', ymin, 0],
            ['Trái', xmin, 1],
            ['Dưới', ymax, 2],
            ['Phải', xmax, 3],
          ] as const
        ).map(([label, value, index]) => (
          <label key={label} className="text-xs font-medium">
            {label}
            <Input className="mt-1" type="number" min={0} max={1000} value={value} onChange={(e) => setBox(index, e.target.value)} />
          </label>
        ))}
      </div>
    </div>
  )
}

export function ListeningScanReview({
  draft,
  images,
  pages,
  busy,
  audioName,
  onAudio,
  onCancel,
  onDiscard,
  onRecut,
  onSave,
}: {
  draft: Draft
  images: Record<string, string>
  pages: string[]
  busy: boolean
  audioName?: string | null
  onAudio?: (file: File | null) => void
  onCancel: () => void
  onDiscard?: () => void
  onRecut: (next: Draft) => Promise<Record<string, string> | null>
  onSave: (next: Draft) => void
}) {
  const [form, setForm] = useState<Draft>(draft)
  const [shown, setShown] = useState(images)
  const [freshCrops, setFreshCrops] = useState(JSON.stringify(draft.crops))
  const [activePart, setActivePart] = useState<string | null>(null)
  const [activeImage, setActiveImage] = useState<string | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [showTop, setShowTop] = useState(false)
  const [dockPos, setDockPos] = useState({ top: 72, left: 16, width: 148 })
  const reviewRef = useRef<HTMLDivElement>(null)
  const columnRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLElement>(null)
  const stale = JSON.stringify(form.crops) !== freshCrops
  const problems = listeningScanProblems(form, pages.length)
  const warnings = listeningScanWarnings(form)
  const missingAnswer = form.questions.filter((question) => !question.answer).length
  const parts = partCodesOf(form)
  const partKey = parts.join('|')
  const imageTargets = listeningScanImageTargets(form)
  const imageKey = imageTargets.map((item) => `${item.anchorId}:${item.hasCrop ? 1 : 0}`).join('|')

  useEffect(() => {
    const codes = partKey.split('|').filter(Boolean)
    const imageIds = imageKey
      .split('|')
      .filter(Boolean)
      .map((entry) => entry.slice(0, entry.lastIndexOf(':')))
    function onScroll() {
      setShowTop(window.scrollY > DEEP_SCROLL_PX)
      let current = codes[0] ?? null
      for (const code of codes) {
        const node = document.getElementById(partAnchorId(code))
        if (node && node.getBoundingClientRect().top <= 120) current = code
      }
      setActivePart(current)

      const threshold = Math.max(180, window.innerHeight * 0.45)
      let matchedImage: string | null = null
      for (const id of imageIds) {
        const node = document.getElementById(id)
        if (!node) continue
        const rect = node.getBoundingClientRect()
        if (rect.bottom >= 120 && rect.top <= threshold) {
          matchedImage = id
          break
        }
      }
      setActiveImage(matchedImage)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [partKey, imageKey])

  useLayoutEffect(() => {
    const pinTop = 72
    function place() {
      const column = columnRef.current
      const review = reviewRef.current
      if (!column || !review) return
      const columnBox = column.getBoundingClientRect()
      if (columnBox.width === 0) return
      const reviewBox = review.getBoundingClientRect()
      const dockHeight = dockRef.current?.offsetHeight ?? 160
      let top = Math.max(pinTop, columnBox.top)
      if (reviewBox.bottom < top + dockHeight) top = Math.max(8, reviewBox.bottom - dockHeight)
      const next = { top: Math.round(top), left: Math.round(columnBox.left), width: Math.round(columnBox.width) }
      setDockPos((current) => (current.top === next.top && current.left === next.left && current.width === next.width ? current : next))
    }
    place()
    window.addEventListener('scroll', place, { passive: true })
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  }, [partKey, imageKey, showTop, stale])

  function jump(code: string) {
    document.getElementById(partAnchorId(code))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setActivePart(code)
  }

  function jumpImage(item: ListeningScanImageTarget) {
    document.getElementById(item.anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setActivePart(item.partCode)
    setActiveImage(item.anchorId)
  }

  function patchCrop(file: string, next: Draft['crops'][number]) {
    setForm((current) => ({ ...current, crops: current.crops.map((crop) => (crop.file === file ? next : crop)) }))
  }

  function patchQuestion(index: number, next: Draft['questions'][number]) {
    setForm((current) => ({ ...current, questions: current.questions.map((question, i) => (i === index ? next : question)) }))
  }

  function addGroupGraphic(groupIndex: number) {
    setForm((current) => {
      const group = current.groups[groupIndex]
      if (!group) return current
      const nums = current.questions.filter((q) => q.groupKey === group.key).map((q) => q.number).sort((a, b) => a - b)
      const firstNum = nums[0] ?? (Number(/\d+/.exec(group.key)?.[0]) || 62)
      const file = group.imageFile || `fig-q${String(firstNum).padStart(3, '0')}.jpg`
      const hasCrop = current.crops.some((c) => c.file === file)
      const defaultPage = Math.min(pages.length || 1, Math.max(1, current.pages.find((p) => p.role === 'part3-4')?.page ?? 1))
      return {
        ...current,
        groups: current.groups.map((g, i) => (i === groupIndex ? { ...g, imageFile: file } : g)),
        crops: hasCrop
          ? current.crops
          : [...current.crops, { file, page: defaultPage, kind: 'graphic', manual: true, questionNumbers: nums, box: [100, 100, 450, 900] }],
      }
    })
  }

  function removeGroupGraphic(groupIndex: number) {
    setForm((current) => {
      const group = current.groups[groupIndex]
      if (!group?.imageFile) return current
      const file = group.imageFile
      const nextGroups = current.groups.map((g, i) => (i === groupIndex ? { ...g, imageFile: null } : g))
      const stillUsed = nextGroups.some((g) => g.imageFile === file) || current.questions.some((q) => q.imageFile === file)
      return {
        ...current,
        groups: nextGroups,
        crops: stillUsed ? current.crops : current.crops.filter((c) => c.file !== file),
      }
    })
  }

  function addQuestionPhoto(index: number) {
    setForm((current) => {
      const q = current.questions[index]
      if (!q) return current
      const file = q.imageFile || `q${String(q.number).padStart(3, '0')}.jpg`
      const hasCrop = current.crops.some((c) => c.file === file)
      const defaultPage = Math.min(pages.length || 1, Math.max(1, current.pages.find((p) => p.role === 'part1-photos')?.page ?? 1))
      return {
        ...current,
        questions: current.questions.map((item, i) => (i === index ? { ...item, imageFile: file } : item)),
        crops: hasCrop
          ? current.crops
          : [...current.crops, { file, page: defaultPage, kind: 'photo', manual: true, questionNumbers: [q.number], box: [100, 100, 480, 900] }],
      }
    })
  }

  async function recut() {
    const next = await onRecut(form)
    if (!next) return
    setShown(next)
    setFreshCrops(JSON.stringify(form.crops))
  }

  return (
    <div ref={reviewRef} className="grid grid-cols-1 items-start gap-4 md:grid-cols-[10.5rem_minmax(0,1fr)]">
      <div ref={columnRef} className="hidden md:block" />
      <div className="min-w-0 space-y-4">
        <ReviewDock
          parts={parts}
          imageTargets={imageTargets}
          active={activePart}
          activeImage={activeImage}
          busy={busy}
          canSave={problems.length === 0 && !stale}
          stale={stale}
          showTop={showTop}
          pos={dockPos}
          dockRef={dockRef}
          onJump={jump}
          onJumpImage={jumpImage}
          onRecut={() => void recut()}
          onSave={() => onSave(form)}
          onRequestDiscard={() => setConfirmDiscard(true)}
          onTop={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold tracking-[0.06em] text-gold-deep uppercase">Chưa lưu vào ngân hàng</p>
          <h2 className="serif mt-1 text-3xl">Kiểm tra đề Listening trước khi lưu</h2>
          <p className="mt-1 text-sm text-ink-soft">Trang là trang Gemini đã chọn. Kéo khung trên trang đó để tự cắt. Ảnh bên dưới khung là ảnh sẽ gắn vào đề khi lưu.</p>
        </div>
        <Button type="button" variant="paper" onClick={onCancel}>
          Chọn file khác
        </Button>
      </div>

      <Card className="p-5">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-sm font-medium">
            Mã đề
            <Input className="mt-1" value={form.code} onChange={(e) => setForm((current) => ({ ...current, code: e.target.value }))} />
          </label>
          <label className="block text-sm font-medium">
            Tên đề
            <Input className="mt-1" value={form.title} onChange={(e) => setForm((current) => ({ ...current, title: e.target.value }))} />
          </label>
          <label className="block text-sm font-medium">
            Thời gian (phút)
            <Input
              className="mt-1"
              type="number"
              min={1}
              max={240}
              value={Math.round(form.durationSeconds / 60)}
              onChange={(e) => setForm((current) => ({ ...current, durationSeconds: Math.max(60, (Number(e.target.value) || 1) * 60) }))}
            />
          </label>
          <p className="self-end text-sm text-ink-soft">{form.questions.length} câu</p>
        </div>
      </Card>

      {onAudio ? (
        <Card className="p-5">
          <h3 className="font-semibold">File nghe</h3>
          <div className="mt-3">
            <FilePick
              label="Chọn file nghe"
              accept="audio/mpeg,audio/mp4,audio/wav,audio/x-m4a,.mp3,.m4a,.wav"
              chosen={audioName ?? null}
              hint="Gắn cho cả phần nghe khi lưu đề."
              onFiles={(files) => onAudio(files[0] ?? null)}
            />
          </div>
        </Card>
      ) : null}

      {warnings.length > 0 ? (
        <ul className="rounded-xl bg-gold/10 p-3 text-sm text-ink-soft">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}

      {parts.map((code) => {
        const groups = form.groups.map((group, groupIndex) => ({ group, groupIndex })).filter(({ group }) => group.partCode === code)
        const questions = form.questions.map((question, index) => ({ question, index })).filter(({ question }) => question.partCode === code)
        return (
          <section key={code} id={partAnchorId(code)} className="scroll-mt-24 space-y-4">
            <h3 className="text-[15px] font-bold tracking-[0.04em] text-gold-deep uppercase">{partName(code)}</h3>
            {groups.map(({ group, groupIndex }) => {
              const crop = group.imageFile ? form.crops.find((item) => item.file === group.imageFile) : undefined
              return (
                <Card key={group.key} id={scanGroupAnchorId(group.partCode, group.key)} className="scroll-mt-24 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold">Nhóm {group.key}</p>
                    {!crop ? (
                      <Button type="button" variant="paper" className="px-3 py-1.5 text-xs" onClick={() => addGroupGraphic(groupIndex)}>
                        + Thêm khung biểu đồ
                      </Button>
                    ) : (
                      <Button type="button" variant="ghost" className="px-3 py-1.5 text-xs text-danger" onClick={() => removeGroupGraphic(groupIndex)}>
                        Bỏ biểu đồ
                      </Button>
                    )}
                  </div>
                  <label className="mt-3 block text-sm">
                    Hướng dẫn
                    <textarea
                      value={group.instructions ?? ''}
                      rows={2}
                      onChange={(e) =>
                        setForm((current) => ({
                          ...current,
                          groups: current.groups.map((item, i) => (i === groupIndex ? { ...item, instructions: e.target.value } : item)),
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-ink/10 bg-cream px-3 py-2 text-sm outline-none focus:border-button focus:ring-2 focus:ring-button/30"
                    />
                  </label>
                  {crop ? <CropEditor crop={crop} image={shown[crop.file]} pageImage={pages[crop.page - 1]} pageCount={pages.length} onChange={(next) => patchCrop(crop.file, next)} /> : null}
                </Card>
              )
            })}
            {questions.map(({ question, index }) => {
              const groupImageFile = question.groupKey ? form.groups.find((g) => g.key === question.groupKey)?.imageFile : undefined
              const crop = question.imageFile && question.imageFile !== groupImageFile ? form.crops.find((item) => item.file === question.imageFile) : undefined
              return (
                <Card key={`${question.partCode}-${question.number}`} id={scanQuestionAnchorId(question.partCode, question.number)} className="scroll-mt-24 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-ink-soft">
                      {shortPart(question.partCode)} • Câu {question.number}
                      {question.groupKey ? ` • nhóm ${question.groupKey}` : ''}
                    </p>
                    {question.partCode === 'PART_1' && !crop ? (
                      <Button type="button" variant="paper" className="px-3 py-1.5 text-xs" onClick={() => addQuestionPhoto(index)}>
                        + Thêm khung ảnh
                      </Button>
                    ) : null}
                  </div>
                  <label className="mt-3 block text-sm font-medium">
                    Đề bài
                    <textarea value={question.prompt} rows={2} onChange={(e) => patchQuestion(index, { ...question, prompt: e.target.value })} className="mt-1 w-full rounded-xl border border-ink/10 bg-cream px-3 py-2 text-sm outline-none focus:border-button focus:ring-2 focus:ring-button/30" />
                  </label>
                  {crop ? <CropEditor crop={crop} image={shown[crop.file]} pageImage={pages[crop.page - 1]} pageCount={pages.length} onChange={(next) => patchCrop(crop.file, next)} /> : null}
                  <div className="mt-3 grid gap-2">
                    {question.options.map((option) => (
                      <label key={option.key} className="flex items-center gap-2 text-sm">
                        <input
                          type="radio"
                          name={`scan-answer-${index}`}
                          checked={question.answer === option.key}
                          onChange={() => patchQuestion(index, { ...question, answer: option.key })}
                        />
                        <span className="w-5 font-bold">{option.key}</span>
                        <Input value={option.text} onChange={(e) => patchQuestion(index, { ...question, options: question.options.map((item) => (item.key === option.key ? { ...item, text: e.target.value } : item)) })} />
                      </label>
                    ))}
                  </div>
                </Card>
              )
            })}
          </section>
        )
      })}

      {stale ? <p className="text-sm text-ink-soft">Khung cắt đã đổi. Bấm Cắt lại ảnh để xem ảnh mới trước khi lưu.</p> : null}
      {missingAnswer > 0 ? <p className="text-sm text-ink-soft">{missingAnswer} câu chưa có đáp án. Đề sẽ được lưu ở dạng bản nháp.</p> : null}
      {problems.length > 0 ? (
        <ul className="rounded-xl border border-danger/25 bg-danger-soft p-3 text-sm text-danger" role="alert">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>Hủy</Button>
        {stale ? (
          <Button type="button" variant="paper" loading={busy} onClick={() => void recut()}>
            {busy ? 'Đang cắt…' : 'Cắt lại ảnh'}
          </Button>
        ) : null}
        <Button type="button" loading={busy} disabled={stale || problems.length > 0} onClick={() => onSave(form)}>
          {busy ? 'Đang lưu…' : 'Lưu đề vào ngân hàng'}
        </Button>
      </div>
      </div>
      {confirmDiscard ? (
        <Modal title="Hủy lần tạo đề này?" onClose={() => setConfirmDiscard(false)}>
          <p className="text-sm text-ink-soft">
            Mọi chỉnh sửa chưa lưu của đề <span className="font-semibold">{form.title || form.code}</span> sẽ bị bỏ.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="paper" onClick={() => setConfirmDiscard(false)}>
              Giữ lại
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                setConfirmDiscard(false)
                ;(onDiscard ?? onCancel)()
              }}
            >
              Hủy Đề
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
