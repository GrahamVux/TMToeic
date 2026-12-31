import { Button } from '@/components/ui/Button'
import { FilePick } from '@/components/ui/FilePick'
import { Input } from '@/components/ui/Primitives'
import { processUploadedBackground } from '@/features/site/custom-background'
import {
  useCreateCustomThemePreset,
  useDeleteCustomThemePreset,
  useUpdateCustomThemePreset,
} from '@/features/site/site.queries'
import { useColorMode, useThemePreview } from '@/features/site/SiteSettingsProvider'
import { AnnotatedColorField, ThemeLivePreview } from '@/features/site/ThemeLivePreview'
import { apiAssetUrl, ApiError } from '@/lib/api'
import {
  DEFAULT_SITE_THEME,
  MAX_CUSTOM_THEME_PRESETS,
  type CustomThemePresetDto,
  type CustomThemePresetId,
  type SiteSettingsDto,
  type SiteThemeDto,
} from '@toeic/shared'
import { Check, Pencil, Trash2, Upload, X } from 'lucide-react'
import { useEffect, useState } from 'react'

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Không đọc được dữ liệu ảnh đã xử lý.'))
    reader.readAsDataURL(blob)
  })
}

async function compressToSafeDataUrl(blob: Blob): Promise<string> {
  const initial = await blobToDataUrl(blob)
  if (initial.length <= 1_450_000) return initial

  const bitmapUrl = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Không nén lại được ảnh nền.'))
      el.src = bitmapUrl
    })
    const scale = Math.min(1, 1280 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ nén ảnh Canvas.')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const fallbackDataUrl = canvas.toDataURL('image/webp', 0.72)
    if (fallbackDataUrl.length <= 1_900_000) return fallbackDataUrl
    throw new Error('Ảnh nền vẫn quá lớn sau khi nén. Hãy chọn ảnh nhẹ hơn.')
  } finally {
    URL.revokeObjectURL(bitmapUrl)
  }
}

export function AdminCustomPresetSection({
  presets,
  onSiteSynced,
  onNotice,
}: {
  presets: CustomThemePresetDto[]
  onSiteSynced: (site: SiteSettingsDto) => void
  onNotice: (message: string) => void
}) {
  const { colorMode } = useColorMode()
  const setThemePreview = useThemePreview()
  const createPreset = useCreateCustomThemePreset()
  const updatePreset = useUpdateCustomThemePreset()
  const deletePreset = useDeleteCustomThemePreset()

  const [editingId, setEditingId] = useState<CustomThemePresetId | null>(null)
  const [label, setLabel] = useState('')
  const [theme, setTheme] = useState<SiteThemeDto>({ ...DEFAULT_SITE_THEME })
  const [scrimOpacity, setScrimOpacity] = useState(0.72)
  const [preferredMode, setPreferredMode] = useState<'light' | 'dark'>('light')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [pendingObjectUrl, setPendingObjectUrl] = useState<string | null>(null)
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null)
  const [allowForStudents, setAllowForStudents] = useState(true)
  const [applyAsSiteTheme, setApplyAsSiteTheme] = useState(false)
  const [fullPreviewOn, setFullPreviewOn] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<CustomThemePresetId | null>(null)
  const [error, setError] = useState<string | null>(null)

  const editorOpen = editingId !== null || previewUrl !== null

  useEffect(() => {
    return () => {
      if (pendingObjectUrl) URL.revokeObjectURL(pendingObjectUrl)
    }
  }, [pendingObjectUrl])

  function clearDraft() {
    if (pendingObjectUrl) URL.revokeObjectURL(pendingObjectUrl)
    setPendingObjectUrl(null)
    setEditingId(null)
    setLabel('')
    setTheme({ ...DEFAULT_SITE_THEME })
    setScrimOpacity(0.72)
    setPreferredMode('light')
    setPreviewUrl(null)
    setImageDataUrl(null)
    setAllowForStudents(true)
    setApplyAsSiteTheme(false)
    setFullPreviewOn(false)
    setError(null)
    setThemePreview(null)
  }

  function startEdit(preset: CustomThemePresetDto) {
    if (pendingObjectUrl) URL.revokeObjectURL(pendingObjectUrl)
    setPendingObjectUrl(null)
    setEditingId(preset.id)
    setLabel(preset.label)
    setTheme({ ...preset.theme })
    setScrimOpacity(preset.scrimOpacity)
    setPreferredMode(preset.preferredMode)
    setPreviewUrl(apiAssetUrl(preset.imageUrl))
    setImageDataUrl(null)
    setFullPreviewOn(false)
    setError(null)
  }

  function syncFullPreview(nextTheme: SiteThemeDto, nextBg: string | null, nextScrim: number, active: boolean) {
    if (active && nextBg) {
      setThemePreview({
        theme: nextTheme,
        customBgUrl: nextBg,
        customScrim: nextScrim,
      })
    } else if (!active) {
      setThemePreview(null)
    }
  }

  async function onPickImage(file: File | undefined) {
    if (!file) return
    setError(null)
    setProcessing(true)
    try {
      const processed = await processUploadedBackground(file)
      const safeDataUrl = await compressToSafeDataUrl(processed.blob)
      if (pendingObjectUrl) URL.revokeObjectURL(pendingObjectUrl)
      const nextUrl = URL.createObjectURL(processed.blob)
      setPendingObjectUrl(nextUrl)
      setPreviewUrl(nextUrl)
      setImageDataUrl(safeDataUrl)
      setTheme(processed.theme)
      setPreferredMode(processed.preferredMode)
      setScrimOpacity(processed.scrimOpacity)
      if (!label.trim()) {
        const base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
        setLabel(base.slice(0, 60) || 'Preset nền mới')
      }
      if (fullPreviewOn) {
        syncFullPreview(processed.theme, nextUrl, processed.scrimOpacity, true)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xử lý được ảnh nền.')
    } finally {
      setProcessing(false)
    }
  }

  async function submitPreset() {
    setError(null)
    const trimmed = label.trim()
    if (trimmed.length < 2) {
      setError('Nhập tên preset tối thiểu 2 ký tự.')
      return
    }
    try {
      if (editingId) {
        const res = await updatePreset.mutateAsync({
          id: editingId,
          input: {
            label: trimmed,
            theme,
            scrimOpacity,
            preferredMode,
            ...(imageDataUrl ? { imageDataUrl } : {}),
          },
        })
        onSiteSynced(res.site)
        onNotice(`Đã cập nhật preset “${res.preset.label}”.`)
        clearDraft()
      } else {
        if (!imageDataUrl) {
          setError('Hãy tải một ảnh nền trước khi duyệt preset.')
          return
        }
        const res = await createPreset.mutateAsync({
          label: trimmed,
          imageDataUrl,
          theme,
          scrimOpacity,
          preferredMode,
          allowForStudents,
          applyAsSiteTheme,
        })
        onSiteSynced(res.site)
        onNotice(`Đã duyệt và lưu preset “${res.preset.label}”.`)
        clearDraft()
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không lưu được preset giao diện.')
    }
  }

  async function removePreset(id: CustomThemePresetId) {
    setError(null)
    try {
      const res = await deletePreset.mutateAsync(id)
      if (editingId === id) clearDraft()
      else setThemePreview(null)
      setConfirmDeleteId(null)
      onSiteSynced(res.site)
      onNotice('Đã xóa preset tùy chỉnh.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không xóa được preset.')
    }
  }

  const busy = processing || createPreset.isPending || updatePreset.isPending || deletePreset.isPending

  return (
    <div className="mt-6 space-y-4 border-t border-gold/25 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-ink">
          Preset ảnh nền do Admin tạo ({presets.length}/{MAX_CUSTOM_THEME_PRESETS})
        </h3>
        {!editorOpen && presets.length < MAX_CUSTOM_THEME_PRESETS ? (
          <span className="text-xs text-ink-soft">Tải ảnh để hệ thống tự phối màu WCAG AA rồi duyệt lưu.</span>
        ) : null}
      </div>

      {presets.length > 0 ? (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {presets.map((preset) => (
            <div
              key={preset.id}
              className="flex items-center justify-between gap-2.5 rounded-2xl border border-ink/12 bg-paper p-2.5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <img
                  src={apiAssetUrl(preset.imageUrl)}
                  alt=""
                  className="h-11 w-14 shrink-0 rounded-xl border border-ink/15 object-cover"
                />
                <span className="truncate text-sm font-semibold text-ink">{preset.label}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {confirmDeleteId === preset.id ? (
                  <>
                    <Button
                      type="button"
                      variant="danger"
                      className="h-8 px-2.5 py-0 text-xs"
                      loading={deletePreset.isPending}
                      onClick={() => void removePreset(preset.id)}
                    >
                      Xóa
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-8 px-2 py-0 text-xs"
                      disabled={deletePreset.isPending}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Hủy
                    </Button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label={`Sửa preset ${preset.label}`}
                      onClick={() => startEdit(preset)}
                      className="grid size-8 place-items-center rounded-lg text-ink-soft transition hover:bg-cream hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button/50"
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa preset ${preset.label}`}
                      onClick={() => setConfirmDeleteId(preset.id)}
                      className="grid size-8 place-items-center rounded-lg text-ink-soft transition hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/50"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <FilePick
        label={editingId ? 'Đổi ảnh nền cho preset đang sửa (tùy chọn)' : 'Tải ảnh nền tạo preset mới'}
        accept="image/png,image/jpeg,image/webp"
        hint="PNG, JPEG hoặc WebP tối đa 15MB (tự nén WebP tối đa 1600px)"
        onFiles={(files) => void onPickImage(files[0])}
      />

      {processing ? (
        <p className="inline-flex items-center gap-2 text-xs font-medium text-ink-soft">
          <Upload className="size-3.5" /> Đang nén ảnh và phân tích bảng màu đạt tương phản AA…
        </p>
      ) : null}

      {editorOpen ? (
        <div className="space-y-4 rounded-2xl border border-button/30 bg-paper/75 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-ink">
              {editingId ? 'Chỉnh sửa preset tùy chỉnh' : 'Xem trước & Duyệt preset mới'}
            </h4>
            <Button type="button" variant="ghost" className="h-9 px-3 py-0 text-xs" onClick={clearDraft}>
              <X className="size-3.5" /> Đóng
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-ink">
              Tên preset
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="VD: Thư viện mùa đông"
                className="mt-1 h-10"
                maxLength={60}
              />
            </label>

            <label className="text-xs font-semibold text-ink">
              Độ phủ mờ bảo vệ chữ ({Math.round(scrimOpacity * 100)}%)
              <input
                type="range"
                min={0.45}
                max={0.9}
                step={0.01}
                value={scrimOpacity}
                onChange={(e) => {
                  const next = Number(e.target.value)
                  setScrimOpacity(next)
                  if (fullPreviewOn) syncFullPreview(theme, previewUrl, next, true)
                }}
                className="mt-3 w-full accent-[var(--color-button)]"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <AnnotatedColorField
              fieldKey="primary"
              value={theme.primary}
              compareBg={theme.paper}
              onChange={(primary) => {
                const next = { ...theme, primary }
                setTheme(next)
                if (fullPreviewOn) syncFullPreview(next, previewUrl, scrimOpacity, true)
              }}
            />
            <AnnotatedColorField
              fieldKey="primarySoft"
              value={theme.primarySoft}
              onChange={(primarySoft) => {
                const next = { ...theme, primarySoft }
                setTheme(next)
                if (fullPreviewOn) syncFullPreview(next, previewUrl, scrimOpacity, true)
              }}
            />
            <AnnotatedColorField
              fieldKey="paper"
              value={theme.paper}
              onChange={(paper) => {
                const next = { ...theme, paper }
                setTheme(next)
                if (fullPreviewOn) syncFullPreview(next, previewUrl, scrimOpacity, true)
              }}
            />
            <AnnotatedColorField
              fieldKey="button"
              value={theme.button ?? DEFAULT_SITE_THEME.button!}
              onChange={(button) => {
                const next = { ...theme, button }
                setTheme(next)
                if (fullPreviewOn) syncFullPreview(next, previewUrl, scrimOpacity, true)
              }}
            />
          </div>

          <ThemeLivePreview
            theme={theme}
            backgroundImageUrl={previewUrl}
            scrimOpacity={scrimOpacity}
            mode={colorMode}
            previewing={fullPreviewOn}
            onToggleFullPreview={() => {
              const next = !fullPreviewOn
              setFullPreviewOn(next)
              syncFullPreview(theme, previewUrl, scrimOpacity, next)
            }}
          />

          {!editingId ? (
            <div className="flex flex-wrap gap-4 text-xs font-medium text-ink">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={allowForStudents}
                  onChange={(e) => setAllowForStudents(e.target.checked)}
                  className="size-4 accent-[var(--color-button)]"
                />
                Cho phép học viên chọn preset này
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={applyAsSiteTheme}
                  onChange={(e) => setApplyAsSiteTheme(e.target.checked)}
                  className="size-4 accent-[var(--color-button)]"
                />
                Áp dụng làm giao diện mặc định toàn cổng
              </label>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="gold"
              className="h-10 px-5 py-0 text-xs"
              loading={createPreset.isPending || updatePreset.isPending}
              disabled={busy}
              onClick={() => void submitPreset()}
            >
              <Check className="size-4" />
              {editingId ? 'Lưu thay đổi preset' : 'Duyệt & Lưu preset'}
            </Button>
            <Button type="button" variant="ghost" className="h-10 px-4 py-0 text-xs" disabled={busy} onClick={clearDraft}>
              Hủy
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
