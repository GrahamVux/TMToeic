import { cn } from '@/lib/cn'
import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

export type SelectMenuOption<T extends string = string> = {
  value: T
  label: string
  description?: string
  disabled?: boolean
}

export function SelectMenu<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder,
  icon,
  highlighted = false,
  size = 'md',
  className,
  buttonClassName,
  menuClassName,
}: {
  value: T
  options: ReadonlyArray<SelectMenuOption<T>>
  onChange: (next: T) => void
  ariaLabel: string
  placeholder?: string
  icon?: ReactNode
  highlighted?: boolean
  size?: 'sm' | 'md'
  className?: string
  buttonClassName?: string
  menuClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const selected = options.find((opt) => opt.value === value) ?? null

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function pick(next: T) {
    onChange(next)
    setOpen(false)
  }

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex w-full items-center justify-between gap-2 border bg-cream text-left text-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
          size === 'sm' ? 'h-9 rounded-lg px-3 text-xs' : 'h-10 rounded-xl px-3.5 text-sm',
          highlighted ? 'border-button font-semibold' : 'border-ink/15 font-medium hover:border-button/60',
          buttonClassName,
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {icon}
          <span className={cn('truncate leading-normal', !selected && placeholder ? 'text-ink-soft' : '')}>
            {selected ? selected.label : (placeholder ?? '')}
          </span>
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-ink-soft transition-transform duration-150', open && 'rotate-180')} />
      </button>

      {open ? (
        <div
          className={cn(
            'absolute top-full left-0 z-40 mt-1.5 min-w-full w-max max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-gold/35 bg-cream shadow-[0_16px_40px_rgba(15,23,42,0.18)]',
            menuClassName,
          )}
        >
          <ul role="listbox" aria-label={ariaLabel} className="ux-scroll max-h-72 overflow-y-auto p-1.5 text-sm">
            {options.map((option) => {
              const active = option.value === value
              return (
                <li key={option.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    disabled={option.disabled}
                    onClick={() => pick(option.value)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-50',
                      active ? 'bg-button-soft font-semibold text-ink' : 'text-ink hover:bg-paper',
                    )}
                  >
                    <span className="truncate">{option.label}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {option.description && option.description !== option.label ? (
                        <span className="text-xs font-normal text-ink-soft">{option.description}</span>
                      ) : null}
                      {active ? <Check className="size-4 shrink-0 text-button" /> : null}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
