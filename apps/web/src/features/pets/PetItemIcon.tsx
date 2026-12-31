import { cn } from '@/lib/cn'
import { petItemIconUrl, type PetInventoryItemId } from '@toeic/shared'
import { Egg, Sparkles, Utensils } from 'lucide-react'
import { useState } from 'react'

const PET_ASSETS_BASE = (import.meta.env.VITE_PET_ASSETS_BASE_URL as string | undefined)?.trim() || undefined

const SIZE_MAP = {
  xs: 'size-5',
  sm: 'size-7',
  md: 'size-10',
  lg: 'size-14',
} as const

export function PetItemIcon({
  itemId,
  size = 'sm',
  alt = '',
  className,
}: {
  itemId: PetInventoryItemId
  size?: keyof typeof SIZE_MAP
  alt?: string
  className?: string
}) {
  const url = petItemIconUrl(itemId, PET_ASSETS_BASE)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const dim = SIZE_MAP[size]

  if (failedUrl === url) {
    if (itemId.startsWith('egg-')) return <Egg className={cn(dim, 'shrink-0 text-gold-deep', className)} aria-hidden={!alt} />
    if (itemId === 'evo-stone') return <Sparkles className={cn(dim, 'shrink-0 text-gold-deep', className)} aria-hidden={!alt} />
    return <Utensils className={cn(dim, 'shrink-0 text-gold-deep', className)} aria-hidden={!alt} />
  }

  return (
    <img
      src={url}
      alt={alt}
      aria-hidden={!alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailedUrl(url)}
      className={cn(dim, 'shrink-0 object-contain select-none drop-shadow-[0_4px_8px_rgba(15,23,42,0.2)]', className)}
    />
  )
}
