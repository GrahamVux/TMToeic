import { useSite, useStudyBackdrop } from '@/features/site/SiteSettingsProvider'
import { cn } from '@/lib/cn'
import { Image, ImageOff } from 'lucide-react'

/** Toggle between the active theme backdrop and the plain solid background while studying. */
export function StudyBackdropToggle({ className }: { className?: string }) {
  const site = useSite()
  const { studyBackdrop, toggleStudyBackdrop } = useStudyBackdrop()

  if (site.backgroundMode === 'fixed') return null

  return (
    <button
      type="button"
      aria-pressed={studyBackdrop}
      aria-label={studyBackdrop ? 'Tắt nền chủ đề khi học bài' : 'Bật nền chủ đề khi học bài'}
      title={studyBackdrop ? 'Đang bật nền chủ đề — bấm để về nền gốc dễ nhìn' : 'Đang dùng nền gốc — bấm để bật lại nền chủ đề'}
      onClick={toggleStudyBackdrop}
      className={cn(
        'inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
        studyBackdrop
          ? 'border-gold-deep/35 bg-button-soft text-ink hover:border-gold-deep'
          : 'border-ink/15 bg-cream text-ink-soft hover:border-gold-deep hover:text-ink',
        className,
      )}
    >
      {studyBackdrop ? (
        <Image className="size-3.5 text-gold-deep" aria-hidden="true" />
      ) : (
        <ImageOff className="size-3.5" aria-hidden="true" />
      )}
      <span>{studyBackdrop ? 'Nền chủ đề' : 'Nền gốc'}</span>
    </button>
  )
}
