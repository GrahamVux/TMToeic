import { Input } from '@/components/ui/Primitives'
import { cn } from '@/lib/cn'
import type { SiteThemeDto } from '@toeic/shared'
import { AlertTriangle, CheckCircle2, Eye, EyeOff } from 'lucide-react'
import { bestTextColor, contrastRatio, isValidHex } from './color-palette'

export const THEME_COLOR_HINTS: Record<'primary' | 'primarySoft' | 'paper' | 'button', { label: string; usage: string }> = {
  primary: {
    label: 'Màu chủ đạo (primary)',
    usage: 'Hiển thị ở: thanh tiến độ, viền nhấn, icon quan trọng, tiêu đề phụ và đường link.',
  },
  primarySoft: {
    label: 'Màu nhấn nhạt (primarySoft)',
    usage: 'Hiển thị ở: nền chip/badge trạng thái, nền nhẹ thẻ phụ và hiệu ứng di chuột (hover).',
  },
  paper: {
    label: 'Màu nền cố định (paper)',
    usage: 'Hiển thị ở: nền tổng thể trang (chế độ màu cố định) và nền bên trong các khung nội dung.',
  },
  button: {
    label: 'Màu nút chính (button)',
    usage: 'Hiển thị ở: nút hành động chính ("Bắt đầu làm", "Lưu", "Chơi ngay") và tab đang chọn.',
  },
}

export function AnnotatedColorField({
  fieldKey,
  value,
  compareBg,
  onChange,
  disabled = false,
}: {
  fieldKey: keyof typeof THEME_COLOR_HINTS
  value: string
  compareBg?: string
  onChange: (next: string) => void
  disabled?: boolean
}) {
  const hint = THEME_COLOR_HINTS[fieldKey]
  const valid = isValidHex(value)
  const pickerVal = valid ? value : '#143899'

  let ratio: number | null = null
  if (valid) {
    if (fieldKey === 'button') {
      ratio = contrastRatio(bestTextColor(value), value)
    } else if (fieldKey === 'primary' && compareBg && isValidHex(compareBg)) {
      ratio = contrastRatio(value, compareBg)
    }
  }

  const goodContrast = ratio === null || ratio >= 4.5

  return (
    <div className="space-y-1.5 rounded-2xl border border-ink/12 bg-paper p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm font-semibold text-ink">{hint.label}</label>
        {ratio !== null ? (
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
              goodContrast ? 'bg-success-soft text-success' : 'bg-warn-soft text-warn',
            )}
          >
            {goodContrast ? <CheckCircle2 className="size-3" /> : <AlertTriangle className="size-3" />}
            Tương phản {ratio.toFixed(1)}:1 {goodContrast ? '(đạt AA)' : '(hơi thấp)'}
          </span>
        ) : null}
      </div>

      <p className="text-xs leading-relaxed text-ink-soft">{hint.usage}</p>

      <div className="flex items-center gap-2 pt-1">
        <input
          type="color"
          aria-label={`Chọn ${hint.label}`}
          disabled={disabled}
          value={pickerVal}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-14 shrink-0 cursor-pointer rounded-lg border border-ink/20 bg-cream disabled:opacity-50"
        />
        <Input
          aria-label={`Mã hex ${hint.label}`}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="font-mono text-sm"
          placeholder="#143899"
        />
      </div>
      {!valid ? <p className="text-[11px] text-danger">Nhập mã màu hợp lệ dạng #RRGGBB.</p> : null}
    </div>
  )
}

export function ThemeLivePreview({
  theme,
  backgroundImageUrl,
  scrimOpacity = 0.72,
  mode = 'light',
  previewing,
  onToggleFullPreview,
}: {
  theme: SiteThemeDto
  backgroundImageUrl?: string | null
  scrimOpacity?: number
  mode?: 'light' | 'dark'
  previewing: boolean
  onToggleFullPreview: () => void
}) {
  const safePaper = isValidHex(theme.paper) ? theme.paper : '#f6f8fc'
  const safePrimary = isValidHex(theme.primary) ? theme.primary : '#143899'
  const safeSoft = isValidHex(theme.primarySoft) ? theme.primarySoft : '#dbeafe'
  const safeButton = isValidHex(theme.button ?? '') ? theme.button! : safePrimary
  const buttonInk = bestTextColor(safeButton)
  const ink = mode === 'dark' ? '#f1f5f9' : '#0f172a'
  const inkSoft = mode === 'dark' ? '#cbd5e1' : '#475569'
  const cardBg = mode === 'dark' ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)'
  const scrimColor = mode === 'dark' ? `rgba(9, 14, 26, ${scrimOpacity})` : `rgba(248, 250, 252, ${scrimOpacity})`

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">Xem trước giao diện trước khi lưu</p>
        <button
          type="button"
          onClick={onToggleFullPreview}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50',
            previewing
              ? 'border-button bg-button text-button-ink'
              : 'border-ink/15 bg-cream text-ink hover:border-button',
          )}
        >
          {previewing ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          {previewing ? 'Tắt áp thử toàn trang' : 'Áp thử toàn trang'}
        </button>
      </div>

      {/* Mini App Preview */}
      <div
        className="relative overflow-hidden rounded-2xl border border-ink/15 p-4 shadow-sm"
        style={{ backgroundColor: safePaper }}
      >
        {backgroundImageUrl ? (
          <>
            <img src={backgroundImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0" style={{ backgroundColor: scrimColor }} />
          </>
        ) : null}

        <div className="relative z-10 space-y-3">
          {/* Mini Header */}
          <div
            className="flex items-center justify-between rounded-xl border border-black/10 px-3 py-2"
            style={{ backgroundColor: cardBg, color: ink }}
          >
            <div className="flex items-center gap-2">
              <span className="size-5 rounded-full" style={{ backgroundColor: safePrimary }} />
              <span className="text-xs font-bold">TMToeic</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <span className="rounded-full px-2.5 py-0.5" style={{ backgroundColor: safeButton, color: buttonInk }}>
                Học tập
              </span>
              <span className="px-2 py-0.5" style={{ color: inkSoft }}>
                Xếp hạng
              </span>
            </div>
          </div>

          {/* Mini Sample Card */}
          <div
            className="rounded-xl border border-black/10 p-3.5 space-y-2.5"
            style={{ backgroundColor: cardBg, color: ink }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span
                  className="inline-block rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{ backgroundColor: safeSoft, color: safePrimary }}
                >
                  Đang mở · Badge nhấn nhạt
                </span>
                <p className="mt-1.5 text-sm font-bold">Đề luyện Part 5 — Tuần này</p>
              </div>
              <span className="text-xs font-semibold underline" style={{ color: safePrimary }}>
                Xem chi tiết
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: safeSoft }}>
              <div className="h-full w-3/5 rounded-full" style={{ backgroundColor: safePrimary }} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px]" style={{ color: inkSoft }}>
                18 / 30 câu hoàn thành
              </span>
              <span
                className="inline-flex rounded-lg px-3.5 py-1.5 text-xs font-bold shadow-xs"
                style={{ backgroundColor: safeButton, color: buttonInk }}
              >
                Bắt đầu làm
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
