import type { SiteThemeDto } from '@toeic/shared'
import { buildThemeFromRgbSamples } from './color-palette'

const DB_NAME = 'tm_custom_bg_v1'
const STORE_NAME = 'backgrounds'
const META_PREFIX = 'tm_custom_bg_meta_v1:'
const EVENT_NAME = 'tm-custom-bg-changed'
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024
const MAX_DIMENSION = 1600
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp'])

export type CustomBgMeta = {
  enabled: boolean
  theme: SiteThemeDto
  preferredMode: 'light' | 'dark'
  scrimOpacity: number
  updatedAt: string
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ lưu trữ cục bộ (IndexedDB).'))
      return
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Không mở được kho ảnh nền cục bộ.'))
  })
}

function idbKey(userId: string) {
  return `bg:${userId}`
}

function metaKey(userId: string) {
  return `${META_PREFIX}${userId}`
}

function notifyChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME))
  }
}

export function onCustomBgChange(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(EVENT_NAME, listener)
  return () => window.removeEventListener(EVENT_NAME, listener)
}

export function getCustomBgMeta(userId: string | undefined): CustomBgMeta | null {
  if (!userId) return null
  try {
    const raw = window.localStorage.getItem(metaKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CustomBgMeta>
    if (!parsed || !parsed.theme || typeof parsed.theme.primary !== 'string') return null
    return {
      enabled: Boolean(parsed.enabled),
      theme: parsed.theme,
      preferredMode: parsed.preferredMode === 'dark' ? 'dark' : 'light',
      scrimOpacity: typeof parsed.scrimOpacity === 'number' ? Math.max(0.25, Math.min(0.92, parsed.scrimOpacity)) : 0.72,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function saveCustomBgMeta(userId: string, meta: CustomBgMeta) {
  try {
    window.localStorage.setItem(metaKey(userId), JSON.stringify(meta))
    notifyChange()
  } catch {
    throw new Error('Không lưu được cấu hình màu trên trình duyệt (bộ nhớ đầy hoặc bị khóa).')
  }
}

export async function loadCustomBgBlob(userId: string | undefined): Promise<Blob | null> {
  if (!userId) return null
  try {
    const db = await openDb()
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(idbKey(userId))
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null)
      req.onerror = () => reject(req.error ?? new Error('Không đọc được ảnh nền cục bộ.'))
    })
  } catch {
    return null
  }
}

export async function saveCustomBgBlob(userId: string, blob: Blob): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const req = tx.objectStore(STORE_NAME).put(blob, idbKey(userId))
    req.onsuccess = () => resolve()
    req.onerror = () => {
      const err = req.error
      if (err && err.name === 'QuotaExceededError') {
        reject(new Error('Bộ nhớ trình duyệt đã đầy. Hãy chọn ảnh nhỏ hơn.'))
      } else {
        reject(err ?? new Error('Không lưu được ảnh nền vào trình duyệt.'))
      }
    }
  })
  notifyChange()
}

export async function clearCustomBg(userId: string): Promise<void> {
  try {
    window.localStorage.removeItem(metaKey(userId))
  } catch {
    // ignore
  }
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const req = tx.objectStore(STORE_NAME).delete(idbKey(userId))
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error ?? new Error('Không xóa được ảnh nền cục bộ.'))
    })
  } catch {
    // ignore
  }
  notifyChange()
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Không đọc được file ảnh này. Hãy chọn PNG, JPEG hoặc WebP.'))
    }
    img.src = url
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality))
}

/**
 * Validates, resizes (max 1600px WebP/JPEG), and extracts an accessible theme palette from an uploaded raster image.
 */
export async function processUploadedBackground(file: File): Promise<{
  blob: Blob
  theme: SiteThemeDto
  preferredMode: 'light' | 'dark'
  scrimOpacity: number
  dominantHue: number
}> {
  if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
    throw new Error('Chỉ hỗ trợ ảnh nền định dạng PNG, JPEG hoặc WebP (không nhận SVG).')
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ảnh quá lớn (tối đa 15MB).')
  }

  const img = await loadImageElement(file)
  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale))

  const outCanvas = document.createElement('canvas')
  outCanvas.width = w
  outCanvas.height = h
  const outCtx = outCanvas.getContext('2d')
  if (!outCtx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas.')
  outCtx.drawImage(img, 0, 0, w, h)

  const blob =
    (await canvasToBlob(outCanvas, 'image/webp', 0.82)) ??
    (await canvasToBlob(outCanvas, 'image/jpeg', 0.84))
  if (!blob) throw new Error('Không nén được ảnh nền. Hãy thử file khác.')

  // Sample on a small 96x96 canvas for fast deterministic clustering.
  const sampleCanvas = document.createElement('canvas')
  sampleCanvas.width = 96
  sampleCanvas.height = 96
  const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })
  const samples: Array<[number, number, number]> = []
  if (sCtx) {
    sCtx.drawImage(img, 0, 0, 96, 96)
    const data = sCtx.getImageData(0, 0, 96, 96).data
    for (let i = 0; i < data.length; i += 16) {
      if ((data[i + 3] ?? 255) < 128) continue
      samples.push([data[i]!, data[i + 1]!, data[i + 2]!])
    }
  }

  const extracted = buildThemeFromRgbSamples(samples)
  return { blob, ...extracted }
}
