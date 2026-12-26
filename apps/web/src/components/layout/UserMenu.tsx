import { cn } from '@/lib/cn'
import { AccountAvatar } from '@/components/ui/AccountAvatar'
import { Spinner } from '@/components/ui/LoadingScreen'
import { useOptionalWardrobe } from '@/features/honor/WardrobeContext'
import type { WardrobeTab } from '@/features/honor/frame-wardrobe.utils'
import { Bell, ChevronDown, LogOut, Palette, Sparkles, Target, UserRound, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'

export type UserMenuItem = {
  label: string
  icon: LucideIcon
  to?: string
  onSelect?: () => void
  badge?: string
}

type Props = {
  name: string
  code?: string
  subtitle?: string
  avatarUrl?: string | null
  avatarFrame?: string | null
  settingsPath?: string
  menuItems?: UserMenuItem[]
  compactBelow?: 'sm' | 'xl'
  onOpenWardrobe?: (tab?: WardrobeTab) => void
  onSignOut: () => void
  signingOut?: boolean
}

/**
 * Menu tài khoản: mở bằng click (ổn định trên cả touch) và cũng mở khi hover.
 * Có "cầu nối" (pt-2) giữa nút và popup để con trỏ không bị mất hover khi di chuột xuống.
 */
export function UserMenu({ name, code, subtitle, avatarUrl, avatarFrame, settingsPath = '/settings', menuItems, compactBelow = 'sm', onOpenWardrobe, onSignOut, signingOut = false }: Props) {
  const optionalWardrobe = useOptionalWardrobe()
  const openWardrobe = onOpenWardrobe ?? optionalWardrobe?.openWardrobe
  const [hovered, setHovered] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 640px)').matches : true,
  )
  const open = hovered || pinned
  const wrapRef = useRef<HTMLDivElement>(null)
  const mobilePanelRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)

  function closeAll() {
    window.clearTimeout(closeTimer.current)
    setHovered(false)
    setPinned(false)
  }

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(min-width: 640px)')
    const sync = () => setIsDesktop(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    function onDown(e: MouseEvent) {
      const target = e.target as Node
      if (wrapRef.current?.contains(target) || mobilePanelRef.current?.contains(target)) return
      closeAll()
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') closeAll()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  function hoverOpen() {
    window.clearTimeout(closeTimer.current)
    setHovered(true)
  }
  function hoverClose() {
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setHovered(false), 180)
  }
  // Click: nếu menu đang mở do hover -> "ghim" lại; nếu đã ghim -> đóng hẳn.
  function onToggleClick() {
    if (pinned) closeAll()
    else setPinned(true)
  }

  const subLabel = subtitle ?? (code ? `Mã HV: ${code}` : '')
  const items: UserMenuItem[] = menuItems ?? [
    { to: settingsPath, label: 'Thông tin cá nhân', icon: UserRound },
    { to: `${settingsPath}#theme`, label: 'Giao diện & Chủ đề', icon: Palette },
    openWardrobe
      ? { onSelect: () => openWardrobe('frames'), label: 'Kho khung viền & Ví điểm', icon: Sparkles }
      : { to: `${settingsPath}#frames`, label: 'Kho khung viền & Ví điểm', icon: Sparkles },
    { to: `${settingsPath}#goal`, label: 'Mục tiêu điểm số', icon: Target },
    { to: `${settingsPath}#notify`, label: 'Thông báo & nhắc học', icon: Bell },
  ]

  const menuPanel = (
    <div
      ref={isDesktop ? undefined : mobilePanelRef}
      className={cn(
        isDesktop ? 'absolute top-full right-0 z-40 w-64 pt-2' : 'fixed inset-x-3 top-[4.5rem] z-50 w-auto',
      )}
      role="menu"
    >
      <div className="overflow-hidden rounded-2xl border border-gold/30 bg-cream shadow-[0_16px_40px_rgba(15,23,42,0.18)]">
        <div className="flex items-center gap-3 border-b border-gold/20 bg-teal-soft/60 px-4 py-3">
          <AccountAvatar name={name} url={avatarUrl} frameId={avatarFrame} className="size-10 text-sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{name}</p>
            {subLabel ? <p className="text-[13px] text-ink-soft">{subLabel}</p> : null}
          </div>
        </div>

        <div className="p-1.5">
          {items.map((item) =>
            item.onSelect ? (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  closeAll()
                  item.onSelect?.()
                }}
                className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-[15px] text-ink transition hover:bg-teal-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
              >
                <span className="flex items-center gap-2.5">
                  <item.icon className="size-4 text-ink-soft" />
                  {item.label}
                </span>
                {item.badge ? (
                  <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-bold text-warn tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            ) : (
              <Link
                key={item.label}
                to={item.to ?? settingsPath}
                role="menuitem"
                onClick={closeAll}
                className="flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-[15px] text-ink transition hover:bg-teal-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
              >
                <span className="flex items-center gap-2.5">
                  <item.icon className="size-4 text-ink-soft" />
                  {item.label}
                </span>
                {item.badge ? (
                  <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-bold text-warn tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            ),
          )}
        </div>

        <div className="border-t border-gold/20 p-1.5">
          <button
            type="button"
            role="menuitem"
            disabled={signingOut}
            onClick={() => {
              closeAll()
              onSignOut()
            }}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-danger-soft/75 px-3 py-2 text-[15px] font-semibold text-danger transition hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40 disabled:opacity-70"
          >
            {signingOut ? <Spinner size="xs" tone="current" /> : <LogOut className="size-4" />}
            {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div ref={wrapRef} className="relative shrink-0" onMouseEnter={hoverOpen} onMouseLeave={hoverClose}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-label={`Tài khoản ${name}`}
        aria-expanded={open}
        onClick={onToggleClick}
        className={cn(
          'flex min-h-10 items-center gap-1.5 rounded-full border bg-cream p-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
          compactBelow === 'xl' ? 'xl:gap-2 xl:py-1 xl:pr-3 xl:pl-1.5' : 'sm:gap-2 sm:py-1 sm:pr-3 sm:pl-1.5',
          open ? 'border-gold-deep shadow-sm' : 'border-gold/35 hover:border-gold-deep/60',
        )}
      >
        <AccountAvatar name={name} url={avatarUrl} frameId={avatarFrame} className="size-7 text-[13px]" />
        <span className={cn('hidden text-left leading-none', compactBelow === 'xl' ? 'xl:block' : 'sm:block')}>
          <span className="block max-w-[132px] truncate whitespace-nowrap text-[14px] font-semibold text-ink">{name}</span>
          {subLabel ? <span className="mt-0.5 block max-w-[132px] truncate whitespace-nowrap text-[12px] text-gold-deep">{subLabel}</span> : null}
        </span>
        <ChevronDown className={cn('hidden size-3.5 text-ink-soft transition-transform', compactBelow === 'xl' ? 'xl:block' : 'sm:block', open && 'rotate-180')} />
      </button>

      {open ? (isDesktop || typeof document === 'undefined' ? menuPanel : createPortal(menuPanel, document.body)) : null}
    </div>
  )
}
