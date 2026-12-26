import { useSite } from '@/features/site/SiteSettingsProvider'
import { cn } from '@/lib/cn'
import { useState } from 'react'

const SPIN_PERIOD_MS = 950

/** Returns a negative animation-delay in (-periodMs, 0] so newly mounted spinners stay in phase with #tm-splash. */
export function computeSpinDelayMs(now: number, origin: number, periodMs = SPIN_PERIOD_MS): number {
  if (!Number.isFinite(now) || !Number.isFinite(origin) || !Number.isFinite(periodMs) || periodMs <= 0) return 0
  const elapsed = (((now - origin) % periodMs) + periodMs) % periodMs
  return elapsed === 0 ? 0 : -elapsed
}

function getSpinOrigin(): number {
  if (typeof window === 'undefined') return 0
  const w = window as Window & { __tmSpinOrigin?: number }
  if (typeof w.__tmSpinOrigin !== 'number' || !Number.isFinite(w.__tmSpinOrigin)) {
    w.__tmSpinOrigin = Date.now()
  }
  return w.__tmSpinOrigin
}

const SPINNER_SIZES = {
  xs: 'size-3.5 border-2',
  sm: 'size-4 border-2',
  md: 'size-6 border-[2.5px]',
  lg: 'size-10 border-[3px]',
  xl: 'size-12 border-[3px]',
  fill: 'absolute inset-0 border-[3px]',
} as const

const SPINNER_TONES = {
  brand: 'border-button/20 border-t-button border-r-crimson',
  current: 'border-current/25 border-t-current',
} as const

export function Spinner({
  size = 'md',
  tone = 'brand',
  className,
}: {
  size?: keyof typeof SPINNER_SIZES
  tone?: keyof typeof SPINNER_TONES
  className?: string
}) {
  const [delayMs] = useState(() => computeSpinDelayMs(Date.now(), getSpinOrigin()))
  return (
    <span
      aria-hidden="true"
      className={cn('tm-spinner inline-block shrink-0 rounded-full', SPINNER_SIZES[size], SPINNER_TONES[tone], className)}
      style={delayMs ? { animationDelay: `${delayMs}ms` } : undefined}
    />
  )
}

export function InlineLoading({
  message,
  size = 'sm',
  className,
}: {
  message?: string
  size?: 'xs' | 'sm' | 'md'
  className?: string
}) {
  return (
    <span
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn('inline-flex items-center gap-2 text-sm font-medium text-ink-soft', className)}
    >
      <Spinner size={size} />
      {message ? <span>{message}</span> : null}
    </span>
  )
}

/** Full-screen splash while the app restores a session, before the shell is shown. */
export function LoadingScreen({ message = 'Đang mở cổng học viên…' }: { message?: string }) {
  const site = useSite()
  return (
    <div
      className={`relative grid min-h-screen place-items-center overflow-hidden px-4 py-8 text-ink ${site.backgroundMode === 'fixed' ? 'bg-paper' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[3px] bg-linear-to-r from-button via-navy to-crimson" />
      {site.backgroundMode === 'fixed' ? <div className="pointer-events-none absolute inset-0 site-wash" /> : null}
      <div className="relative z-10 flex min-h-[320px] w-[320px] max-w-[90vw] flex-col items-center justify-center rounded-full px-8 py-9 text-center sm:min-h-[376px] sm:w-[376px] sm:px-10">
        <div
          aria-hidden="true"
          className="loading-medallion pointer-events-none absolute inset-0 rounded-full border-2 border-gold/60 shadow-[0_28px_80px_rgba(15,23,42,0.24)]"
        />
        <div className="relative z-10 flex w-full flex-col items-center justify-center">
          <div className="relative grid size-28 place-items-center sm:size-32">
            <Spinner size="fill" />
            <img
              src={site.logoUrl || '/logo.png'}
              alt=""
              className="size-20 rounded-full bg-cream object-contain ring-2 ring-button/15 shadow-[0_10px_28px_rgba(20,56,153,0.22)] sm:size-24"
            />
          </div>
          <p className="mt-5 max-w-full font-[family-name:var(--font-display)] text-2xl font-extrabold leading-tight tracking-tight break-words text-navy sm:text-[28px]">
            {site.brandName}
          </p>
          <span className="mt-2 inline-flex max-w-full items-center rounded-full bg-crimson-fill px-3.5 py-1 text-xs font-bold tracking-[0.16em] break-words text-white uppercase shadow-2xs">
            {site.slogan}
          </span>
          <p className="mt-4 text-base font-semibold text-ink">{message}</p>
        </div>
      </div>
    </div>
  )
}

/** Centered loader inside a page that already has the app shell. */
export function PageLoading({ message }: { message: string }) {
  return (
    <div className="grid min-h-[46vh] place-items-center px-6" role="status" aria-live="polite" aria-busy="true">
      <div className="flex flex-col items-center text-center">
        <Spinner size="xl" />
        <p className="mt-4 text-base font-medium text-ink-soft">{message}</p>
      </div>
    </div>
  )
}
