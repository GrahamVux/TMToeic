import sharp from 'sharp'
import type { ListeningScanInput } from '@toeic/shared'
import { extractPdfPageTree, type PdfPageImage } from './pdf-page-images'

/**
 * Cuts each box on the PDF page Gemini named, after that page's own /Rotate.
 * The page number comes from Gemini. The box is whatever the editor dragged, or Gemini's box until then.
 */
export async function cutListeningScan(
  pdf: Buffer,
  draft: ListeningScanInput,
  options: { lenient?: boolean } = {},
): Promise<Map<string, Buffer>> {
  const { totalPages, pages } = extractPdfPageTree(pdf)
  if (!pages.length) throw new Error('PDF không có trang ảnh.')
  const byPage = new Map<number, PdfPageImage>(pages.map((p) => [p.page, p]))
  const images = new Map<string, Buffer>()
  const uprights = new Map<number, Buffer>()
  const upright = async (pageNumber: number) => {
    const cached = uprights.get(pageNumber)
    if (cached) return cached
    const page = byPage.get(pageNumber)
    if (!page) return null
    const jpeg = page.rotate ? await sharp(page.data).rotate(page.rotate).jpeg({ quality: 90 }).toBuffer() : page.data
    uprights.set(pageNumber, jpeg)
    return jpeg
  }

  for (const crop of draft.crops) {
    if (images.has(crop.file)) {
      if (options.lenient) continue
      throw new Error(`Khung cắt ${crop.file} bị khai báo hai lần.`)
    }
    if (crop.page < 1 || crop.page > totalPages) {
      if (options.lenient) continue
      throw new Error(`Trang ${crop.page} không có trong PDF. File này có ${totalPages} trang.`)
    }
    const page = await upright(crop.page)
    if (!page) {
      if (options.lenient) continue
      throw new Error(`Trang ${crop.page} trong PDF không có ảnh scan để cắt ${crop.file}.`)
    }
    const cut = await cropBox(page, crop.box, { kind: crop.kind, manual: crop.manual })
    if (!cut) {
      if (options.lenient) continue
      throw new Error(`Không cắt được ${crop.file} ở trang ${crop.page}.`)
    }
    images.set(crop.file, cut)
  }
  return images
}

/** Smaller upright pages so an editor can drag a crop box. Coordinates stay on the 0–1000 scale and match 1-based PDF pages. */
export async function previewListeningPages(pdf: Buffer): Promise<Buffer[]> {
  const { totalPages, pages } = extractPdfPageTree(pdf)
  const byPage = new Map<number, PdfPageImage>(pages.map((p) => [p.page, p]))
  const previews: Buffer[] = []
  let blankPlaceholder: Buffer | null = null
  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    const page = byPage.get(pageNumber)
    if (!page) {
      blankPlaceholder ??= await sharp({ create: { width: 400, height: 560, channels: 3, background: '#f8f6f1' } })
        .jpeg({ quality: 65 })
        .toBuffer()
      previews.push(blankPlaceholder)
      continue
    }
    const image = page.rotate ? sharp(page.data).rotate(page.rotate) : sharp(page.data)
    previews.push(await image.resize({ width: 800, withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer())
  }
  return previews
}

async function cropBox(
  page: Buffer,
  box: [number, number, number, number],
  opts: { kind?: 'photo' | 'graphic'; manual?: boolean } = {},
): Promise<Buffer | null> {
  const meta = await sharp(page).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  const [ymin, xmin, ymax, xmax] = box.map((value) => Math.min(1000, Math.max(0, value)))
  if (ymax - ymin < 20 || xmax - xmin < 20) return null
  const pad = opts.manual ? 0 : opts.kind === 'graphic' ? 4 : 6
  const left = Math.max(0, Math.round((xmin / 1000) * width) - pad)
  const top = Math.max(0, Math.round((ymin / 1000) * height) - pad)
  const cropWidth = Math.min(width - left, Math.round(((xmax - xmin) / 1000) * width) + pad * 2)
  const cropHeight = Math.min(height - top, Math.round(((ymax - ymin) / 1000) * height) + pad * 2)
  if (cropWidth < 2 || cropHeight < 2) return null

  // Respect exact manual boxes and keep dark table headers intact on graphics.
  if (opts.manual || opts.kind === 'graphic') {
    return sharp(page)
      .extract({ left, top, width: cropWidth, height: cropHeight })
      .jpeg({ quality: 88 })
      .toBuffer()
  }

  const extracted = await sharp(page).extract({ left, top, width: cropWidth, height: cropHeight }).greyscale().raw().toBuffer({ resolveWithObject: true })
  const trimmed = trimDarkEdges(extracted.data, extracted.info.width, extracted.info.height)
  return sharp(page)
    .extract({
      left: left + trimmed.left,
      top: top + trimmed.top,
      width: trimmed.width,
      height: trimmed.height,
    })
    .jpeg({ quality: 88 })
    .toBuffer()
}

/** Drops a finger covering the top or bottom edge. A photographed page is much lighter than that strip. */
function trimDarkEdges(data: Buffer, width: number, height: number): { left: number; top: number; width: number; height: number } {
  const mean = (y: number) => {
    let sum = 0
    for (let x = 0; x < width; x += 2) sum += data[y * width + x]!
    return sum / Math.ceil(width / 2)
  }
  let light = false
  for (let y = 0; y < height; y += 4) {
    if (mean(y) > 80) {
      light = true
      break
    }
  }
  if (!light) return { left: 0, top: 0, width, height }
  const dark = (y: number) => mean(y) < 45
  let top = 0
  let bottom = height
  while (top < bottom - 8 && dark(top)) top += 1
  while (bottom - top > 8 && dark(bottom - 1)) bottom -= 1
  return { left: 0, top, width, height: bottom - top }
}
