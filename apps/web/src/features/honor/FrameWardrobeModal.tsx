import { useAuth } from '@/app/AuthContext'
import { AccountAvatar } from '@/components/ui/AccountAvatar'
import { Button, buttonClasses } from '@/components/ui/Button'
import { InlineLoading } from '@/components/ui/LoadingScreen'
import { Badge } from '@/components/ui/Primitives'
import { cn } from '@/lib/cn'
import { getFrameDef, type FrameCategory, type PointLedgerSource } from '@toeic/shared'
import {
  Check,
  Clock,
  Coins,
  Flame,
  Gift,
  Lock,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  filterCatalogFrames,
  filterPointLedger,
  formatFrameExpiry,
  getCatalogFramesForRole,
  summarizePointLedger,
  type FrameFilterId,
  type LedgerFilterId,
  type WardrobeTab,
} from './frame-wardrobe.utils'
import { useEquipFrame, useMyRewards } from './honor.queries'
import { Link } from 'react-router-dom'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const BASE_CATEGORY_FILTERS: Array<{ id: FrameFilterId; label: string }> = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'UNLOCKED', label: 'Đã mở' },
  { id: 'FREE', label: 'Miễn phí' },
  { id: 'CENTER_TOP', label: 'Top Trung Tâm' },
  { id: 'CLASS_TOP', label: 'Top Lớp' },
  { id: 'STREAK', label: 'Mốc Streak' },
  { id: 'STAFF', label: 'Staff / Admin' },
]

function sourceBadge(source: PointLedgerSource): string {
  if (source === 'AUTO_WEEK') return 'Chốt Tuần'
  if (source === 'AUTO_MONTH') return 'Chốt Tháng'
  if (source === 'AUTO_YEAR') return 'Chốt Năm'
  if (source === 'STREAK') return 'Streak'
  if (source === 'PET_SHOP') return 'Shop Pet'
  if (source === 'VOCAB_GAME_ASSIGNMENT') return 'Bài tập game'
  if (source === 'PET_QUEST') return 'Nhiệm vụ Pet'
  return 'Admin'
}

function SourceIcon({ source }: { source: PointLedgerSource }) {
  if (source === 'PET_SHOP') return <ShoppingBag className="size-4 text-crimson" />
  if (source === 'STREAK') return <Flame className="size-4 text-warn" />
  if (source === 'ADMIN') return <ShieldCheck className="size-4 text-olive" />
  return <Trophy className="size-4 text-gold-deep" />
}

export function FrameWardrobeModal({
  open,
  initialTab = 'frames',
  onClose,
}: {
  open: boolean
  initialTab?: WardrobeTab
  onClose: () => void
}) {
  const { user, viewing, frameChanged } = useAuth()
  const rewards = useMyRewards(open && Boolean(user))
  const equip = useEquipFrame()
  const [cat, setCat] = useState<FrameFilterId>('ALL')
  const [tab, setTab] = useState<WardrobeTab>(initialTab)
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilterId>('ALL')
  const [previewFrameId, setPreviewFrameId] = useState(user?.avatarFrame ?? 'none')
  const [error, setError] = useState('')
  const [savedNotice, setSavedNotice] = useState('')

  const baseId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const framesTabRef = useRef<HTMLButtonElement>(null)
  const walletTabRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (open) {
      setTab(initialTab)
      setCat('ALL')
      setLedgerFilter('ALL')
      setPreviewFrameId(user?.avatarFrame ?? 'none')
      setError('')
      setSavedNotice('')
    }
  }, [open, initialTab, user?.avatarFrame])

  useEffect(() => {
    if (!open) return
    const previousFocus = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null
    const previousOverflow = typeof document !== 'undefined' ? document.body.style.overflow : ''
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden'
    }

    const dialog = dialogRef.current
    if (dialog && !dialog.contains(document.activeElement)) {
      const first = dialog.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
      ;(first ?? dialog).focus()
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab' || !dialog) return
      const focusables = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter((el) => el.offsetParent !== null)
      if (focusables.length === 0) {
        e.preventDefault()
        dialog.focus()
        return
      }
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (typeof document !== 'undefined') {
        document.body.style.overflow = previousOverflow
      }
      previousFocus?.focus?.()
    }
  }, [open])

  const isStaff = user?.role === 'ADMIN' || user?.role === 'TEACHER'
  const catalogFrames = useMemo(() => getCatalogFramesForRole(user?.role ?? 'STUDENT'), [user?.role])
  const unlockedMap = useMemo(
    () => new Map((rewards.data?.unlockedFrames ?? []).map((u) => [u.frameId, u])),
    [rewards.data?.unlockedFrames],
  )
  const userAvatarFrame = user?.avatarFrame
  const unlockedIds = useMemo(() => {
    const set = new Set<string>(unlockedMap.keys())
    if (userAvatarFrame) set.add(userAvatarFrame)
    return set
  }, [unlockedMap, userAvatarFrame])

  const ledger = rewards.data?.ledger ?? []
  const ledgerSummary = useMemo(() => summarizePointLedger(ledger), [ledger])
  const filteredLedger = useMemo(() => filterPointLedger(ledger, ledgerFilter), [ledger, ledgerFilter])

  if (!open || !user || typeof document === 'undefined') return null

  const equippedFrameId = rewards.data?.avatarFrame ?? user.avatarFrame ?? 'none'
  const points = rewards.data?.rewardPoints ?? user.rewardPoints ?? 0
  const unlockedCount = isStaff
    ? catalogFrames.length
    : catalogFrames.filter((f) => unlockedIds.has(f.id)).length

  const activeDef = getFrameDef(previewFrameId)
  const unlockInfo = unlockedMap.get(previewFrameId)
  const isUnlocked = isStaff || unlockedIds.has(previewFrameId)
  const isEquippedPreview = equippedFrameId === previewFrameId
  const previewExpiry = unlockInfo ? formatFrameExpiry(unlockInfo.expiresAt) : null

  const categoryFilters = BASE_CATEGORY_FILTERS.filter((item) => isStaff || item.id !== ('STAFF' satisfies FrameCategory))
  const visibleFrames = filterCatalogFrames(catalogFrames, cat, unlockedIds, isStaff)

  async function handleEquip(frameId: string) {
    if (viewing || equip.isPending) return
    setError('')
    setSavedNotice('')
    try {
      const res = await equip.mutateAsync(frameId)
      frameChanged(res.avatarFrame)
      setPreviewFrameId(res.avatarFrame)
      setSavedNotice(`Đã đeo khung “${getFrameDef(res.avatarFrame).name}”!`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đổi được khung viền.')
    }
  }

  function handleTabKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>, current: WardrobeTab) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const next: WardrobeTab =
      e.key === 'Home' ? 'frames' : e.key === 'End' ? 'wallet' : current === 'frames' ? 'wallet' : 'frames'
    setTab(next)
    ;(next === 'frames' ? framesTabRef : walletTabRef).current?.focus()
  }

  const framesTabId = `${baseId}-tab-frames`
  const walletTabId = `${baseId}-tab-wallet`
  const framesPanelId = `${baseId}-panel-frames`
  const walletPanelId = `${baseId}-panel-wallet`

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Kho khung viền và ví điểm thưởng"
        className="ui-dialog flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-gold/45 bg-cream text-ink shadow-[0_24px_70px_rgba(15,23,42,0.32)] focus:outline-none sm:max-h-[min(86dvh,740px)] sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gold/25 bg-paper px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl border border-gold/40 bg-button-soft text-gold-deep">
              <Sparkles className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="serif truncate text-lg font-bold text-ink sm:text-xl">Kho Khung Viền &amp; Ví Điểm Thưởng</h2>
              <p className="truncate text-xs text-ink-soft">
                Khung đang đeo hiển thị đồng bộ trên thanh tài khoản, bảng xếp hạng và hồ sơ.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng hộp thoại"
            onClick={onClose}
            className="grid size-10 shrink-0 place-items-center rounded-full border border-ink/12 bg-cream text-ink-soft transition hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Primary Tabs */}
        <div
          role="tablist"
          aria-label="Mục trong kho khung viền và ví điểm"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-gold/25 bg-cream px-4 sm:px-6"
        >
          <button
            ref={framesTabRef}
            id={framesTabId}
            type="button"
            role="tab"
            aria-selected={tab === 'frames'}
            aria-controls={framesPanelId}
            tabIndex={tab === 'frames' ? 0 : -1}
            onClick={() => setTab('frames')}
            onKeyDown={(e) => handleTabKeyDown(e, 'frames')}
            className={cn(
              'inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-button/50',
              tab === 'frames' ? 'border-button text-gold-deep' : 'border-transparent text-ink-soft hover:text-ink',
            )}
          >
            <span>Bộ sưu tập Khung viền</span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                tab === 'frames' ? 'bg-button-soft text-gold-deep' : 'bg-paper-2 text-ink-soft',
              )}
            >
              {unlockedCount}/{catalogFrames.length}
            </span>
          </button>

          <button
            ref={walletTabRef}
            id={walletTabId}
            type="button"
            role="tab"
            aria-selected={tab === 'wallet'}
            aria-controls={walletPanelId}
            tabIndex={tab === 'wallet' ? 0 : -1}
            onClick={() => setTab('wallet')}
            onKeyDown={(e) => handleTabKeyDown(e, 'wallet')}
            className={cn(
              'inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-button/50',
              tab === 'wallet' ? 'border-button text-gold-deep' : 'border-transparent text-ink-soft hover:text-ink',
            )}
          >
            <Coins className="size-4 text-warn" />
            <span>Ví điểm thưởng</span>
            <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-bold text-warn tabular-nums">
              {points.toLocaleString('vi-VN')} điểm
            </span>
          </button>
        </div>

        {rewards.error ? (
          <div className="mx-4 mt-3 shrink-0 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger sm:mx-6" role="alert">
            Không tải được dữ liệu ví điểm và khung viền.
          </div>
        ) : null}

        {tab === 'frames' ? (
          <div
            id={framesPanelId}
            role="tabpanel"
            aria-labelledby={framesTabId}
            className="flex min-h-0 flex-1 flex-col overflow-hidden md:grid md:grid-cols-[290px_minmax(0,1fr)]"
          >
            {/* Mobile Sticky Preview Bar */}
            <div className="shrink-0 border-b border-gold/25 bg-paper px-4 py-3 md:hidden">
              <div className="flex items-center gap-3">
                <AccountAvatar
                  name={user.fullName}
                  url={user.avatarUrl}
                  frameId={previewFrameId}
                  className="size-14 shrink-0 text-base"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-ink">{activeDef.name}</span>
                    {isEquippedPreview ? (
                      <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-bold text-olive">
                        Đang đeo
                      </span>
                    ) : null}
                    {previewExpiry ? (
                      <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn tabular-nums">
                        {previewExpiry.short}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-ink-soft">{activeDef.unlockCondition}</p>
                </div>
                <div className="shrink-0">
                  {viewing ? null : isUnlocked ? (
                    <Button
                      type="button"
                      className="px-3 py-1.5 text-xs"
                      loading={equip.isPending}
                      disabled={isEquippedPreview}
                      onClick={() => void handleEquip(previewFrameId)}
                    >
                      {equip.isPending ? 'Đang lưu…' : isEquippedPreview ? 'Đang đeo' : 'Đeo khung'}
                    </Button>
                  ) : (
                    <Button type="button" variant="navy" className="px-3 py-1.5 text-xs" disabled>
                      <Lock className="size-3.5" /> Khóa
                    </Button>
                  )}
                </div>
              </div>
              {savedNotice ? (
                <p role="status" className="mt-2 rounded-lg bg-success-soft px-2.5 py-1 text-xs font-medium text-olive">
                  {savedNotice}
                </p>
              ) : null}
              {error ? (
                <p role="alert" className="mt-2 rounded-lg bg-danger-soft px-2.5 py-1 text-xs font-medium text-danger">
                  {error}
                </p>
              ) : null}
            </div>

            {/* Desktop Left Preview Sidebar */}
            <aside className="ux-scroll hidden border-r border-gold/25 bg-paper p-5 md:flex md:flex-col md:overflow-y-auto">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone={isEquippedPreview ? 'olive' : isUnlocked ? 'teal' : 'paper'}>
                    {isEquippedPreview ? 'Đang đeo' : isUnlocked ? 'Đã mở khóa' : 'Chưa mở khóa'}
                  </Badge>
                  {previewExpiry ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-warn/30 bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn tabular-nums">
                      <Clock className="size-3 shrink-0" />
                      {previewExpiry.full}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-col items-center rounded-2xl border border-gold/25 bg-cream p-4 text-center">
                  <div className="py-2">
                    <AccountAvatar
                      name={user.fullName}
                      url={user.avatarUrl}
                      frameId={previewFrameId}
                      className="size-24 text-2xl"
                    />
                  </div>
                  <h3 className="serif mt-2 text-lg font-bold text-ink">{activeDef.name}</h3>
                  <p className="mt-0.5 text-xs font-semibold text-gold-deep">
                    {activeDef.badgeLabel} • {activeDef.durationHint}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-ink-soft">{activeDef.unlockCondition}</p>
                </div>

                <div className="rounded-2xl border border-gold/25 bg-cream p-3.5 text-center">
                  <p className="text-xs font-medium text-ink-soft">Xem thử trên thanh tài khoản</p>
                  <div className="mt-2 inline-flex max-w-full items-center gap-2 rounded-full border border-gold/40 bg-paper py-1 pr-3 pl-1.5">
                    <AccountAvatar
                      name={user.fullName}
                      url={user.avatarUrl}
                      frameId={previewFrameId}
                      className="size-7 text-[12px]"
                    />
                    <span className="max-w-[155px] truncate text-xs font-semibold text-ink">{user.fullName}</span>
                  </div>
                </div>

                {savedNotice ? (
                  <p role="status" className="rounded-xl border border-olive/25 bg-success-soft px-3 py-2 text-center text-xs font-semibold text-olive">
                    {savedNotice}
                  </p>
                ) : null}
                {error ? (
                  <p role="alert" className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-center text-xs font-medium text-danger">
                    {error}
                  </p>
                ) : null}

                {viewing ? (
                  <p className="rounded-xl border border-gold/30 bg-cream px-3 py-2 text-center text-xs text-ink-soft">
                    Chế độ xem thử không cho phép đổi khung.
                  </p>
                ) : isUnlocked ? (
                  <Button
                    type="button"
                    className="w-full"
                    loading={equip.isPending}
                    disabled={isEquippedPreview}
                    onClick={() => void handleEquip(previewFrameId)}
                  >
                    {equip.isPending ? 'Đang lưu…' : isEquippedPreview ? 'Đang đeo khung này' : 'Đeo khung viền này'}
                  </Button>
                ) : (
                  <Button type="button" variant="navy" className="w-full" disabled>
                    <Lock className="size-3.5" /> Hoàn thành điều kiện để mở
                  </Button>
                )}
              </div>
            </aside>

            {/* Right Frame Grid Column */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-cream">
              <div className="ux-scroll flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-gold/20 bg-cream px-4 py-3 sm:flex-wrap sm:overflow-visible sm:px-5">
                {categoryFilters.map((c) => {
                  const label =
                    c.id === 'ALL'
                      ? `Tất cả (${catalogFrames.length})`
                      : c.id === 'UNLOCKED'
                        ? `Đã mở (${unlockedCount})`
                        : c.label
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCat(c.id)}
                      className={cn(
                        'shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                        cat === c.id
                          ? 'border-button bg-button text-button-ink'
                          : 'border-gold/35 bg-paper text-ink-soft hover:bg-teal-soft hover:text-ink',
                      )}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>

              <div className="ux-scroll min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
                {rewards.isPending ? (
                  <>
                    <InlineLoading size="xs" message="Đang tải khung viền…" className="mb-3" />
                    <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-3" aria-busy="true" aria-label="Đang tải khung viền">
                      {Array.from({ length: 6 }).map((_, idx) => (
                        <div key={idx} className="h-40 animate-pulse rounded-2xl border border-gold/20 bg-paper" />
                      ))}
                    </div>
                  </>
                ) : null}

                {!rewards.isPending && visibleFrames.length === 0 ? (
                  <div className="rounded-2xl border border-gold/30 bg-paper p-6 text-center text-sm text-ink-soft">
                    Chưa có khung viền nào trong nhóm lọc này.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                    {visibleFrames.map((f) => {
                      const u = unlockedMap.get(f.id)
                      const unlocked = isStaff || unlockedIds.has(f.id)
                      const equipped = equippedFrameId === f.id
                      const selected = previewFrameId === f.id
                      const exp = u ? formatFrameExpiry(u.expiresAt) : null

                      return (
                        <button
                          key={f.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            setPreviewFrameId(f.id)
                            setError('')
                          }}
                          onDoubleClick={() => {
                            if (unlocked && !equipped && !viewing && !equip.isPending) {
                              void handleEquip(f.id)
                            }
                          }}
                          className={cn(
                            'flex flex-col items-center rounded-2xl border p-3 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                            selected
                              ? 'border-button bg-teal-soft/55 ring-2 ring-button/25'
                              : 'border-gold/30 bg-paper hover:border-gold-deep/55',
                            !unlocked && 'opacity-80',
                          )}
                        >
                          {/* Row 1: Status & Expiry Pills (normal flow, never overlaps SVG) */}
                          <div className="flex w-full items-center justify-between gap-1.5">
                            {equipped ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-olive px-2 py-0.5 text-[11px] font-bold text-white">
                                <Check className="size-3" /> Đang đeo
                              </span>
                            ) : unlocked ? (
                              <span className="inline-flex items-center rounded-full bg-button-soft px-2 py-0.5 text-[11px] font-semibold text-gold-deep">
                                Đã mở
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-paper-2 px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                                <Lock className="size-3" /> Khóa
                              </span>
                            )}

                            {exp ? (
                              <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn tabular-nums">
                                {exp.short}
                              </span>
                            ) : null}
                          </div>

                          {/* Row 2: Avatar + Frame SVG Stage */}
                          <div className="my-2.5 py-1">
                            <AccountAvatar
                              name={user.fullName}
                              url={user.avatarUrl}
                              frameId={f.id}
                              className="size-16 text-sm"
                            />
                          </div>

                          {/* Row 3: Name & Category Badge */}
                          <span className="line-clamp-1 w-full text-sm font-semibold text-ink">{f.name}</span>
                          <span className="mt-0.5 line-clamp-1 w-full text-xs text-ink-soft">{f.badgeLabel}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div
            id={walletPanelId}
            role="tabpanel"
            aria-labelledby={walletTabId}
            className="ux-scroll flex min-h-0 flex-1 flex-col overflow-y-auto md:grid md:grid-cols-[310px_minmax(0,1fr)] md:overflow-hidden"
          >
            {/* Left Wallet Summary Sidebar */}
            <aside className="ux-scroll shrink-0 border-b border-gold/25 bg-paper p-4 sm:p-5 md:overflow-y-auto md:border-r md:border-b-0">
              <div className="rounded-2xl border border-warn/35 bg-warn-soft/75 p-4">
                <p className="text-xs font-semibold tracking-wider text-warn uppercase">Số dư hiện tại</p>
                <p className="serif mt-1.5 text-4xl font-bold text-ink tabular-nums">
                  {points.toLocaleString('vi-VN')}
                </p>
                <p className="text-xs text-ink-soft">Điểm thưởng vinh danh</p>

                {ledger.length > 0 ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-warn/25 pt-3 text-xs">
                    <div>
                      <p className="text-ink-soft">Tổng nhận</p>
                      <p className="font-bold text-olive tabular-nums">+{ledgerSummary.totalEarned.toLocaleString('vi-VN')}đ</p>
                    </div>
                    <div>
                      <p className="text-ink-soft">Đã đổi</p>
                      <p className="font-bold text-crimson tabular-nums">−{ledgerSummary.totalSpent.toLocaleString('vi-VN')}đ</p>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="mt-4 rounded-2xl border border-gold/35 bg-cream p-4">
                {isStaff ? (
                  <>
                    <div className="flex items-center gap-2 text-sm font-semibold text-gold-deep">
                      <Trophy className="size-4" /> Quản lý Xếp hạng &amp; Điểm thưởng
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                      Xem bảng xếp hạng lớp, cấu hình mức thưởng Top 3 và cộng/trừ điểm cho học viên.
                    </p>
                    <Link
                      to="/admin/honor"
                      onClick={onClose}
                      className={buttonClasses('gold', 'mt-3 w-full text-xs')}
                    >
                      Mở trang Xếp hạng →
                    </Link>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2 text-sm font-semibold text-gold-deep">
                      <ShoppingBag className="size-4" /> Shop Đổi Điểm Vườn Pet
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                      Dùng điểm thưởng để đổi <strong>Trứng Pet</strong>, <strong>Thức ăn</strong> và <strong>Đá Tiến Hóa</strong>. Quà tặng &amp; voucher học viện sẽ tiếp tục được bổ sung.
                    </p>
                    <Link
                      to="/pets?tab=shop"
                      onClick={onClose}
                      className={buttonClasses('gold', 'mt-3 w-full text-xs')}
                    >
                      Mở Shop Đổi Điểm →
                    </Link>
                  </>
                )}
              </div>

              {!isStaff ? (
                <div className="mt-4 rounded-2xl border border-gold/25 bg-cream p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Gift className="size-3.5 text-gold-deep" /> Cách tích lũy điểm thưởng
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs text-ink-soft">
                    <li>• Đạt Top 3 Bảng Lớp hoặc Toàn Trung Tâm (Tuần · Tháng · Năm).</li>
                    <li>• Đạt các mốc chuỗi học liên tiếp 7, 30, 100 ngày.</li>
                    <li>• Được giáo viên thưởng nóng khi hoàn thành tốt mục tiêu.</li>
                  </ul>
                </div>
              ) : null}
            </aside>

            {/* Right Ledger Column */}
            <div className="flex min-h-0 flex-1 flex-col bg-cream md:overflow-hidden">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-gold/20 bg-cream px-4 py-3 sm:px-5">
                <h3 className="text-sm font-bold text-ink">Lịch sử biến động điểm</h3>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: 'Tất cả' },
                      { id: 'IN', label: 'Điểm nhận (+)' },
                      { id: 'OUT', label: 'Đã dùng (−)' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setLedgerFilter(f.id)}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
                        ledgerFilter === f.id
                          ? 'border-button bg-button text-button-ink'
                          : 'border-gold/35 bg-paper text-ink-soft hover:bg-teal-soft hover:text-ink',
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ux-scroll min-h-0 flex-1 p-4 sm:p-5 md:overflow-y-auto">
                {rewards.isPending ? (
                  <>
                    <InlineLoading size="xs" message="Đang tải lịch sử điểm…" className="mb-2.5" />
                    <div className="space-y-2.5" aria-busy="true" aria-label="Đang tải lịch sử điểm">
                      {Array.from({ length: 4 }).map((_, idx) => (
                        <div key={idx} className="h-16 animate-pulse rounded-2xl border border-gold/20 bg-paper" />
                      ))}
                    </div>
                  </>
                ) : !rewards.error && ledger.length === 0 ? (
                  <div className="rounded-2xl border border-gold/30 bg-paper p-5 text-center">
                    <p className="text-sm font-medium text-ink">Chưa có giao dịch điểm thưởng nào.</p>
                    <p className="mt-1 text-xs text-ink-soft">
                      {isStaff
                        ? 'Các giao dịch thưởng hoặc điều chỉnh điểm của tài khoản sẽ hiện tại đây.'
                        : 'Đạt Top 3 Tuần/Tháng hoặc các mốc Streak để nhận điểm thưởng đầu tiên!'}
                    </p>
                    {!isStaff ? (
                      <Link
                        to="/honor"
                        onClick={onClose}
                        className={buttonClasses('paper', 'mt-3 text-xs')}
                      >
                        Xem Bảng xếp hạng →
                      </Link>
                    ) : null}
                  </div>
                ) : !rewards.error && filteredLedger.length === 0 ? (
                  <div className="rounded-2xl border border-gold/30 bg-paper p-5 text-center text-sm text-ink-soft">
                    Không có giao dịch nào phù hợp bộ lọc đang chọn.
                  </div>
                ) : (
                  <ul className="divide-y divide-gold/20 rounded-2xl border border-gold/30 bg-paper">
                    {filteredLedger.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-gold/25 bg-cream">
                            <SourceIcon source={item.source} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">{item.reason}</p>
                            <p className="text-xs text-ink-soft tabular-nums">
                              {sourceBadge(item.source)} •{' '}
                              {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.createdAt))}
                            </p>
                          </div>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 text-sm font-bold tabular-nums',
                            item.delta >= 0 ? 'text-olive' : 'text-crimson',
                          )}
                        >
                          {item.delta >= 0 ? `+${item.delta.toLocaleString('vi-VN')}` : `−${Math.abs(item.delta).toLocaleString('vi-VN')}`} điểm
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
