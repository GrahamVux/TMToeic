import { Button } from '@/components/ui/Button'
import { FilePick } from '@/components/ui/FilePick'
import {
  clearCustomBg,
  getCustomBgMeta,
  loadCustomBgBlob,
  processUploadedBackground,
  saveCustomBgBlob,
  saveCustomBgMeta,
} from '@/features/site/custom-background'
import { AnnotatedColorField, ThemeLivePreview } from '@/features/site/ThemeLivePreview'
import { useThemePreview } from '@/features/site/SiteSettingsProvider'
import { DEFAULT_SITE_THEME, type SiteThemeDto } from '@toeic/shared'
import { ImagePlus, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export function CustomBackgroundSection({
  userId,
  disabled,
  onNotice,
}: {
  userId: string
  disabled: boolean
  onNotice: (text: string, isError?: boolean) => void
}) {
  const setPreview = useThemePreview()
  const [hasSaved, setHasSaved] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [theme, setTheme] = useState<SiteThemeDto>({ ...DEFAULT_SITE_THEME })
  const [autoTheme, setAutoTheme] = useState<SiteThemeDto | null>(null)
  const [preferredMode, setPreferredMode] = useState<'light' | 'dark'>('light')
  const [scrimOpacity, setScrimOpacity] = useState(0.72)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [processing, setProcessing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [fullPreview, setFullPreview] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const urlRef = useRef<string | null>(null)

  function replacePreviewUrl(nextBlob: Blob | null) {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
    if (nextBlob) {
      const nextUrl = URL.createObjectURL(nextBlob)
      urlRef.current = nextUrl
      setPreviewUrl(nextUrl)
    } else {
      setPreviewUrl(null)
    }
  }

  useEffect(() => {
    let alive = true
    const meta = getCustomBgMeta(userId)
    if (meta) {
      setEnabled(meta.enabled)
      setTheme(meta.theme)
      setAutoTheme(meta.theme)
      setPreferredMode(meta.preferredMode)
      setScrimOpacity(meta.scrimOpacity)
    }
    void loadCustomBgBlob(userId).then((b) => {
      if (!alive) return
      if (b) {
        setHasSaved(true)
        setBlob(b)
        replacePreviewUrl(b)
      }
    })
    return () => {
      alive = false
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = null
      }
      setPreview(null)
    }
  }, [userId, setPreview])

  useEffect(() => {
    if (!fullPreview) return
    setPreview({
      theme,
      customBgUrl: previewUrl,
      customScrim: scrimOpacity,
      colorMode: preferredMode,
    })
  }, [fullPreview, theme, previewUrl, scrimOpacity, preferredMode, setPreview])

  async function handleFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setProcessing(true)
    try {
      const res = await processUploadedBackground(file)
      setBlob(res.blob)
      replacePreviewUrl(res.blob)
      setTheme(res.theme)
      setAutoTheme(res.theme)
      setPreferredMode(res.preferredMode)
      setScrimOpacity(res.scrimOpacity)
      setEnabled(true)
      onNotice('Đã phân tích ảnh nền và tự chọn bộ màu nổi bật đạt chuẩn tương phản AA!')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xử lý được ảnh nền.')
    } finally {
      setProcessing(false)
    }
  }

  async function handleSave() {
    if (!blob) return
    setError(null)
    setSaving(true)
    try {
      await saveCustomBgBlob(userId, blob)
      saveCustomBgMeta(userId, {
        enabled: true,
        theme,
        preferredMode,
        scrimOpacity,
        updatedAt: new Date().toISOString(),
      })
      setHasSaved(true)
      setEnabled(true)
      setFullPreview(false)
      setPreview(null)
      onNotice('Đã lưu ảnh nền và bảng màu cá nhân trên trình duyệt này.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được ảnh nền cá nhân.')
    } finally {
      setSaving(false)
    }
  }

  async function handleRemove() {
    setError(null)
    setSaving(true)
    try {
      await clearCustomBg(userId)
      setHasSaved(false)
      setEnabled(false)
      setBlob(null)
      replacePreviewUrl(null)
      setFullPreview(false)
      setPreview(null)
      onNotice('Đã gỡ ảnh nền cá nhân và quay về giao diện lớp học.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gỡ được ảnh nền.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-6 space-y-4 border-t border-gold/25 pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
            <ImagePlus className="size-4 text-gold-deep" />
            Ảnh nền cá nhân (lưu trên trình duyệt này)
          </h3>
          <p className="mt-0.5 text-xs text-ink-soft">
            Tải ảnh bất kỳ lên — hệ thống tự nén WebP, phân tích tông màu nổi bật và căn chỉnh độ tương phản chữ dễ đọc. Ảnh chỉ lưu cục bộ trên máy này (không đồng bộ sang thiết bị khác).
          </p>
        </div>
        {hasSaved || previewUrl ? (
          <Button
            type="button"
            variant="ghost"
            disabled={disabled || saving}
            onClick={() => void handleRemove()}
            className="text-xs text-danger"
          >
            <Trash2 className="size-3.5" /> Gỡ nền cá nhân
          </Button>
        ) : null}
      </div>

      <FilePick
        label={processing ? 'Đang phân tích màu ảnh…' : previewUrl ? 'Đổi ảnh nền khác' : 'Chọn hoặc kéo thả ảnh nền cá nhân'}
        accept="image/png,image/jpeg,image/webp"
        hint="PNG, JPEG hoặc WebP (tối đa 15MB, tự thu gọn về 1600px)"
        disabled={disabled || processing || saving}
        onFiles={(files) => void handleFile(files[0])}
      />

      {error ? (
        <p role="alert" className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}

      {previewUrl ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-ink">
              <label className="inline-flex items-center gap-2">
                <span>Chế độ nền:</span>
                <select
                  value={preferredMode}
                  onChange={(e) => setPreferredMode(e.target.value as 'light' | 'dark')}
                  className="h-9 rounded-lg border border-ink/15 bg-cream px-2.5 text-xs font-semibold"
                >
                  <option value="light">Sáng (chữ tối)</option>
                  <option value="dark">Tối (chữ sáng)</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-2">
                <span>Độ mờ lớp phủ:</span>
                <input
                  type="range"
                  min={0.35}
                  max={0.9}
                  step={0.05}
                  value={scrimOpacity}
                  onChange={(e) => setScrimOpacity(Number(e.target.value))}
                  className="w-24 accent-[var(--color-button)]"
                />
                <span className="tabular-nums">{Math.round(scrimOpacity * 100)}%</span>
              </label>
            </div>
            {autoTheme ? (
              <Button
                type="button"
                variant="paper"
                className="h-9 text-xs"
                onClick={() => setTheme(autoTheme)}
              >
                <RotateCcw className="size-3.5" /> Dùng lại màu tự động
              </Button>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <AnnotatedColorField
              fieldKey="primary"
              value={theme.primary}
              compareBg={theme.paper}
              disabled={disabled}
              onChange={(primary) => setTheme((prev) => ({ ...prev, primary }))}
            />
            <AnnotatedColorField
              fieldKey="primarySoft"
              value={theme.primarySoft}
              disabled={disabled}
              onChange={(primarySoft) => setTheme((prev) => ({ ...prev, primarySoft }))}
            />
            <AnnotatedColorField
              fieldKey="paper"
              value={theme.paper}
              disabled={disabled}
              onChange={(paper) => setTheme((prev) => ({ ...prev, paper }))}
            />
            <AnnotatedColorField
              fieldKey="button"
              value={theme.button ?? DEFAULT_SITE_THEME.button!}
              disabled={disabled}
              onChange={(button) => setTheme((prev) => ({ ...prev, button }))}
            />
          </div>

          <ThemeLivePreview
            theme={theme}
            backgroundImageUrl={previewUrl}
            scrimOpacity={scrimOpacity}
            mode={preferredMode}
            previewing={fullPreview}
            onToggleFullPreview={() => {
              setFullPreview((v) => {
                const next = !v
                if (!next) setPreview(null)
                return next
              })
            }}
          />

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              loading={saving}
              disabled={disabled || saving}
              onClick={() => void handleSave()}
            >
              {hasSaved && enabled ? 'Cập nhật nền & màu cá nhân' : 'Áp dụng nền cá nhân'}
            </Button>
            <span className="text-xs text-ink-soft">
              {hasSaved && enabled ? 'Đang bật nền cá nhân trên máy này.' : 'Bấm Áp dụng để lưu thay đổi.'}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  )
}
