import { inflateSync } from 'node:zlib'

export type PdfCompositeLayer =
  | { kind: 'image'; data: Buffer; rect: [number, number, number, number]; turn: 0 | 90 | 180 | 270; flipY: boolean }
  | { kind: 'whiteRect'; rect: [number, number, number, number] }

/** One photographed page, in the order a PDF viewer shows. Orphan images that no page uses are left out. */
export type PdfPageImage = {
  page: number
  rotate: 0 | 90 | 180 | 270
  data: Buffer
  /** Present when /CropBox clips a single-image page in unrotated image space: [top, left, bottom, right] in 0..1. */
  cropRect?: [number, number, number, number]
  /** Present when /Contents composites multiple image strips/patches onto the page's visible box. */
  composite?: { aspectRatio: number; nativeWidth: number; layers: PdfCompositeLayer[] }
}

export type PdfPageTree = { totalPages: number; pages: PdfPageImage[] }

type PdfBox = [number, number, number, number]
type NormRect = [number, number, number, number]
type Mat6 = [number, number, number, number, number, number]
type NamedImage = { width: number; height: number; data: Buffer }
type PaintedItem =
  | { kind: 'image'; image: NamedImage; box: PdfBox; turn: 0 | 90 | 180 | 270; flipY: boolean }
  | { kind: 'whiteRect'; box: PdfBox }

type XrefEntry =
  | { kind: 'offset'; offset: number }
  | { kind: 'objstm'; stmId: number; index: number }

type ParsedObjStm = { byId: Map<number, string>; byIndex: string[] }

type PdfStore = {
  pdf: Buffer
  rootId: number
  entries: Map<number, XrefEntry>
  objStms: Map<number, ParsedObjStm>
}

type PdfObject = { dict: string; stream: Buffer | null; rawValue?: string }

/**
 * Reads the page tree and returns each page's JPEG alongside the total PDF page count.
 * Page numbers always match the PDF viewer's 1-based index even when a cover/text page has no JPEG.
 */
export function extractPdfPageTree(pdf: Buffer): PdfPageTree {
  const store = readXref(pdf)
  if (!store.rootId) return { totalPages: 0, pages: [] }
  const root = readObjectById(store, store.rootId)
  const pagesId = refId(root.dict, '/Pages')
  if (!pagesId) return { totalPages: 0, pages: [] }
  const state = { totalPages: 0, pages: [] as PdfPageImage[] }
  walk(store, pagesId, state, 0, undefined, undefined, undefined)
  return state
}

export function extractPdfPages(pdf: Buffer): PdfPageImage[] {
  return extractPdfPageTree(pdf).pages
}

function walk(
  store: PdfStore,
  id: number,
  state: PdfPageTree,
  inheritedRotate: 0 | 90 | 180 | 270,
  inheritedResources: string | undefined,
  inheritedMediaBox: PdfBox | undefined,
  inheritedCropBox: PdfBox | undefined,
) {
  const obj = readObjectById(store, id)
  if (!obj.dict) return
  const ownRotate = hasRotation(obj.dict) ? rotation(obj.dict) : inheritedRotate
  const ownResources = hasResources(obj.dict) ? obj.dict : inheritedResources
  const ownMediaBox = parseBox(obj.dict, '/MediaBox') ?? inheritedMediaBox
  const ownCropBox = parseBox(obj.dict, '/CropBox') ?? inheritedCropBox

  if (/\/Type\s*\/Pages\b/.test(obj.dict)) {
    for (const child of refIds(obj.dict.match(/\/Kids\s*\[([\s\S]*?)\]/)?.[1] ?? '')) {
      walk(store, child, state, ownRotate, ownResources, ownMediaBox, ownCropBox)
    }
    return
  }
  if (!/\/Type\s*\/Page\b/.test(obj.dict)) return
  state.totalPages += 1
  const pageNumber = state.totalPages
  const resourcesDict = hasResources(obj.dict) ? obj.dict : (ownResources ?? obj.dict)
  const namedImages = pageNamedImages(store, resourcesDict)
  if (namedImages.size === 0) return

  const viewBox = ownCropBox ?? ownMediaBox
  const contentText = readPageContents(store, obj.dict)
  const painted = contentText ? parsePaintedItems(contentText, namedImages, viewBox) : []
  const paintedImages = painted.filter((p): p is Extract<PaintedItem, { kind: 'image' }> => p.kind === 'image')

  let best: NamedImage | null = null
  for (const img of namedImages.values()) {
    const area = img.width * img.height || img.data.length
    const bestArea = best ? best.width * best.height || best.data.length : 0
    if (!best || area > bestArea) best = img
  }
  if (!best) return

  // Multi-strip / multi-image page (e.g. 8 horizontal JPEG strips + white patch)
  if (paintedImages.length >= 2 && viewBox) {
    const [vx0, vy0, vx1, vy1] = viewBox
    const vw = vx1 - vx0
    const vh = vy1 - vy0
    if (vw > 0 && vh > 0) {
      const layers: PdfCompositeLayer[] = []
      let maxNativeWidth = 0
      for (const item of painted) {
        const rect = toNormRect(item.box, viewBox)
        if (!rectOverlapsUnit(rect)) continue
        if (item.kind === 'image') {
          const spanX = Math.max(0.05, rect[3] - rect[1])
          if (item.image.width > 0) {
            maxNativeWidth = Math.max(maxNativeWidth, Math.round(item.image.width / spanX))
          }
          layers.push({
            kind: 'image',
            data: item.image.data,
            rect,
            turn: item.turn,
            flipY: item.flipY,
          })
        } else {
          layers.push({ kind: 'whiteRect', rect })
        }
      }
      if (layers.some((l) => l.kind === 'image')) {
        state.pages.push({
          page: pageNumber,
          rotate: ownRotate,
          data: best.data,
          composite: {
            aspectRatio: vw / vh,
            nativeWidth: Math.min(2400, Math.max(400, maxNativeWidth || 1600)),
            layers,
          },
        })
        return
      }
    }
  }

  // Single-image page: compute /CropBox clipping rect if narrower than the painted image box (or /MediaBox)
  let cropRect: NormRect | undefined
  if (ownCropBox && viewBox) {
    const imgBox = paintedImages.length === 1 ? paintedImages[0]!.box : ownMediaBox
    if (imgBox) {
      const rect = clampNormRect(toNormRect(ownCropBox, imgBox))
      if (rect[2] - rect[0] > 0.02 && rect[3] - rect[1] > 0.02 && (rect[0] > 0.002 || rect[1] > 0.002 || rect[2] < 0.998 || rect[3] < 0.998)) {
        cropRect = rect
      }
    }
  }

  state.pages.push({
    page: pageNumber,
    rotate: ownRotate,
    data: best.data,
    ...(cropRect ? { cropRect } : {}),
  })
}

function hasRotation(dict: string): boolean {
  return /\/Rotate\s+-?\d+/.test(dict)
}

function hasResources(dict: string): boolean {
  return /\/Resources\b/.test(dict)
}

function parseBox(dict: string, key: string): PdfBox | null {
  const re = new RegExp(`${key}\\s*\\[\\s*(-?\\d+(?:\\.\\d+)?)\\s+(-?\\d+(?:\\.\\d+)?)\\s+(-?\\d+(?:\\.\\d+)?)\\s+(-?\\d+(?:\\.\\d+)?)\\s*\\]`)
  const match = re.exec(dict)
  if (!match) return null
  const x0 = Number(match[1])
  const y0 = Number(match[2])
  const x1 = Number(match[3])
  const y1 = Number(match[4])
  return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]
}

function toNormRect(box: PdfBox, ref: PdfBox): NormRect {
  const rw = ref[2] - ref[0]
  const rh = ref[3] - ref[1]
  if (rw <= 0 || rh <= 0) return [0, 0, 1, 1]
  const top = (ref[3] - box[3]) / rh
  const left = (box[0] - ref[0]) / rw
  const bottom = (ref[3] - box[1]) / rh
  const right = (box[2] - ref[0]) / rw
  return [top, left, bottom, right]
}

function clampNormRect([t, l, b, r]: NormRect): NormRect {
  return [Math.max(0, Math.min(1, t)), Math.max(0, Math.min(1, l)), Math.max(0, Math.min(1, b)), Math.max(0, Math.min(1, r))]
}

function rectOverlapsUnit([t, l, b, r]: NormRect): boolean {
  return r > 0.001 && l < 0.999 && b > 0.001 && t < 0.999
}

function pageNamedImages(store: PdfStore, pageDict: string): Map<string, NamedImage> {
  const result = new Map<string, NamedImage>()
  let resources = pageDict
  const resourceId = refId(pageDict, '/Resources')
  if (resourceId) {
    resources = readObjectById(store, resourceId).dict
    if (!resources) return result
  }
  let xobjects = resources
  const xobjectId = refId(resources, '/XObject')
  if (xobjectId) {
    xobjects = readObjectById(store, xobjectId).dict
    if (!xobjects) return result
  } else {
    xobjects = resources.match(/\/XObject\s*<<([\s\S]*?)>>/)?.[1] ?? ''
  }

  for (const match of xobjects.matchAll(/\/([^\s/[\]()<>]+)\s+(\d+)\s+\d+\s+R/g)) {
    const name = match[1]!
    const id = Number(match[2])
    const image = readObjectById(store, id)
    if (!/\/Subtype\s*\/Image/.test(image.dict) || !/DCTDecode/.test(image.dict) || !image.stream) continue
    const width = Number(/\/Width\s+(\d+)/.exec(image.dict)?.[1] ?? 0)
    const height = Number(/\/Height\s+(\d+)/.exec(image.dict)?.[1] ?? 0)
    result.set(name, { width, height, data: image.stream })
  }
  return result
}

function readPageContents(store: PdfStore, pageDict: string): string {
  const ids: number[] = []
  const single = /\/Contents\s+(\d+)\s+\d+\s+R/.exec(pageDict)
  if (single) {
    ids.push(Number(single[1]))
  } else {
    const arr = /\/Contents\s*\[([\s\S]*?)\]/.exec(pageDict)
    if (arr) ids.push(...refIds(arr[1]!))
  }
  if (!ids.length) return ''

  const parts: string[] = []
  for (const id of ids) {
    const obj = readObjectById(store, id)
    if (!obj.stream) continue
    const decoded = decodeStream(obj.stream, obj.dict)
    if (decoded) parts.push(decoded.toString('latin1'))
  }
  return parts.join('\n')
}

function mulMat(m1: Mat6, m2: Mat6): Mat6 {
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ]
}

function transformPt(m: Mat6, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
}

function ctmOrientation(m: Mat6): { turn: 0 | 90 | 180 | 270; flipY: boolean } {
  const ax = Math.abs(m[0])
  const ay = Math.abs(m[1])
  if (ax >= ay) {
    if (m[0] >= 0 && m[3] >= 0) return { turn: 0, flipY: false }
    if (m[0] >= 0 && m[3] < 0) return { turn: 0, flipY: true }
    if (m[0] < 0 && m[3] < 0) return { turn: 180, flipY: false }
    return { turn: 180, flipY: true }
  }
  if (m[1] > 0) return { turn: 90, flipY: m[2] > 0 }
  return { turn: 270, flipY: m[2] < 0 }
}

function parsePaintedItems(stream: string, namedImages: Map<string, NamedImage>, viewBox?: PdfBox): PaintedItem[] {
  const items: PaintedItem[] = []
  const stack: Array<{ ctm: Mat6; fillWhite: boolean }> = [{ ctm: [1, 0, 0, 1, 0, 0], fillWhite: false }]
  const nums: number[] = []
  let lastName: string | null = null
  let pathPts: Array<[number, number]> = []
  const viewArea = viewBox ? Math.max(1, (viewBox[2] - viewBox[0]) * (viewBox[3] - viewBox[1])) : 1_000_000

  let i = 0
  const len = stream.length
  while (i < len) {
    const ch = stream.charCodeAt(i)
    if (ch === 0x20 || ch === 0x0a || ch === 0x0d || ch === 0x09 || ch === 0x0c || ch === 0x00) {
      i++
      continue
    }
    if (ch === 0x25) {
      while (i < len && stream.charCodeAt(i) !== 0x0a && stream.charCodeAt(i) !== 0x0d) i++
      continue
    }
    if (ch === 0x28) {
      let depth = 1
      i++
      while (i < len && depth > 0) {
        const c = stream.charCodeAt(i)
        if (c === 0x5c) i += 2
        else if (c === 0x28) {
          depth++
          i++
        } else if (c === 0x29) {
          depth--
          i++
        } else i++
      }
      continue
    }
    if (ch === 0x3c) {
      if (stream.charCodeAt(i + 1) === 0x3c) {
        let depth = 1
        i += 2
        while (i < len - 1 && depth > 0) {
          if (stream.charCodeAt(i) === 0x3c && stream.charCodeAt(i + 1) === 0x3c) {
            depth++
            i += 2
          } else if (stream.charCodeAt(i) === 0x3e && stream.charCodeAt(i + 1) === 0x3e) {
            depth--
            i += 2
          } else i++
        }
      } else {
        i++
        while (i < len && stream.charCodeAt(i) !== 0x3e) i++
        i++
      }
      continue
    }
    if (ch === 0x5b || ch === 0x5d || ch === 0x7b || ch === 0x7d) {
      i++
      continue
    }
    if (ch === 0x2f) {
      i++
      const start = i
      while (i < len) {
        const c = stream.charCodeAt(i)
        if (c <= 0x20 || c === 0x2f || c === 0x5b || c === 0x5d || c === 0x3c || c === 0x3e || c === 0x28 || c === 0x29) break
        i++
      }
      lastName = stream.slice(start, i)
      continue
    }
    const start = i
    while (i < len) {
      const c = stream.charCodeAt(i)
      if (c <= 0x20 || c === 0x2f || c === 0x5b || c === 0x5d || c === 0x3c || c === 0x3e || c === 0x28 || c === 0x29 || c === 0x25) break
      i++
    }
    const tok = stream.slice(start, i)
    const num = Number(tok)
    if (tok.length > 0 && !Number.isNaN(num) && /^-?(?:\d+\.?\d*|\.\d+)$/.test(tok)) {
      nums.push(num)
      continue
    }

    const cur = stack[stack.length - 1]!
    switch (tok) {
      case 'q':
        stack.push({ ctm: [...cur.ctm] as Mat6, fillWhite: cur.fillWhite })
        break
      case 'Q':
        if (stack.length > 1) stack.pop()
        break
      case 'cm':
        if (nums.length >= 6) {
          const m = nums.splice(nums.length - 6, 6) as Mat6
          cur.ctm = mulMat(m, cur.ctm)
        }
        break
      case 'rg':
        if (nums.length >= 3) {
          const [r, g, b] = nums.splice(nums.length - 3, 3)
          cur.fillWhite = r! >= 0.98 && g! >= 0.98 && b! >= 0.98
        }
        break
      case 'g':
        if (nums.length >= 1) {
          const g = nums.pop()!
          cur.fillWhite = g >= 0.98
        }
        break
      case 'sc':
      case 'scn':
        if (nums.length >= 3) {
          const [r, g, b] = nums.slice(-3)
          cur.fillWhite = r! >= 0.98 && g! >= 0.98 && b! >= 0.98
        } else if (nums.length === 1) {
          cur.fillWhite = nums[0]! >= 0.98
        } else {
          cur.fillWhite = false
        }
        break
      case 'm':
      case 'l':
        if (nums.length >= 2) {
          const [x, y] = nums.splice(nums.length - 2, 2)
          pathPts.push(transformPt(cur.ctm, x!, y!))
        }
        break
      case 're':
        if (nums.length >= 4) {
          const [x, y, w, h] = nums.splice(nums.length - 4, 4)
          pathPts.push(
            transformPt(cur.ctm, x!, y!),
            transformPt(cur.ctm, x! + w!, y!),
            transformPt(cur.ctm, x!, y! + h!),
            transformPt(cur.ctm, x! + w!, y! + h!),
          )
        }
        break
      case 'f':
      case 'F':
      case 'f*':
        if (cur.fillWhite && pathPts.length >= 3) {
          const xs = pathPts.map((p) => p[0])
          const ys = pathPts.map((p) => p[1])
          const box: PdfBox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
          const area = (box[2] - box[0]) * (box[3] - box[1])
          if (box[2] - box[0] > 1 && box[3] - box[1] > 1 && area < viewArea * 0.25) {
            items.push({ kind: 'whiteRect', box })
          }
        }
        pathPts = []
        break
      case 'n':
      case 'S':
      case 's':
      case 'B':
      case 'b':
      case 'B*':
      case 'b*':
        pathPts = []
        break
      case 'Do':
        if (lastName) {
          const img = namedImages.get(lastName)
          if (img) {
            const corners = [
              transformPt(cur.ctm, 0, 0),
              transformPt(cur.ctm, 1, 0),
              transformPt(cur.ctm, 0, 1),
              transformPt(cur.ctm, 1, 1),
            ]
            const xs = corners.map((c) => c[0])
            const ys = corners.map((c) => c[1])
            const box: PdfBox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
            const { turn, flipY } = ctmOrientation(cur.ctm)
            items.push({ kind: 'image', image: img, box, turn, flipY })
          }
        }
        break
      default:
        break
    }
    if (tok !== 'm' && tok !== 'l' && tok !== 're' && tok !== 'h' && tok !== 'W' && tok !== 'W*') {
      nums.length = 0
    }
    if (tok !== 'Do') lastName = null
  }
  return items
}

function rotation(dict: string): 0 | 90 | 180 | 270 {
  const value = Number(/\/Rotate\s+(-?\d+)/.exec(dict)?.[1] ?? 0)
  const turn = ((value % 360) + 360) % 360
  return turn === 90 || turn === 180 || turn === 270 ? turn : 0
}

function refId(dict: string, key: string): number | null {
  const match = new RegExp(`${key}\\s+(\\d+)\\s+\\d+\\s+R`).exec(dict)
  return match ? Number(match[1]) : null
}

function refIds(dict: string): number[] {
  return [...dict.matchAll(/(\d+)\s+\d+\s+R/g)].map((match) => Number(match[1]))
}

function decodeStream(stream: Buffer, dict: string, defaultColumns = 1): Buffer | null {
  let raw = stream
  if (/\/FlateDecode\b/.test(dict)) {
    try {
      raw = inflateSync(stream)
    } catch {
      return null
    }
  } else if (/\/Filter\b/.test(dict)) {
    return null
  }

  const predictor = Number(/\/Predictor\s+(\d+)/.exec(dict)?.[1] ?? 1)
  if (predictor <= 1) return raw
  const columns = Number(/\/Columns\s+(\d+)/.exec(dict)?.[1] ?? defaultColumns)
  if (columns <= 0) return raw
  if (predictor === 2) return untiffPredictor2(raw, columns)
  if (predictor >= 10) return unfilterPng(raw, columns)
  return raw
}

function unfilterPng(buf: Buffer, columns: number): Buffer {
  const stride = columns + 1
  const rows = Math.floor(buf.length / stride)
  const out = Buffer.alloc(rows * columns)
  for (let r = 0; r < rows; r++) {
    const filter = buf[r * stride]!
    const src = r * stride + 1
    const dst = r * columns
    const prev = (r - 1) * columns
    for (let c = 0; c < columns; c++) {
      const x = buf[src + c]!
      const a = c > 0 ? out[dst + c - 1]! : 0
      const b = r > 0 ? out[prev + c]! : 0
      const ul = r > 0 && c > 0 ? out[prev + c - 1]! : 0
      let val = x
      if (filter === 1) val = (x + a) & 255
      else if (filter === 2) val = (x + b) & 255
      else if (filter === 3) val = (x + Math.floor((a + b) / 2)) & 255
      else if (filter === 4) {
        const p = a + b - ul
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - ul)
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : ul
        val = (x + pr) & 255
      }
      out[dst + c] = val
    }
  }
  return out
}

function untiffPredictor2(buf: Buffer, columns: number): Buffer {
  const out = Buffer.from(buf)
  const rows = Math.floor(out.length / columns)
  for (let r = 0; r < rows; r++) {
    const rowStart = r * columns
    for (let c = 1; c < columns; c++) {
      out[rowStart + c] = (out[rowStart + c]! + out[rowStart + c - 1]!) & 255
    }
  }
  return out
}

function readUIntBE(buf: Buffer, offset: number, width: number): number {
  let value = 0
  for (let i = 0; i < width; i++) {
    value = value * 256 + (buf[offset + i] ?? 0)
  }
  return value
}

function readXref(pdf: Buffer): PdfStore {
  const store: PdfStore = {
    pdf,
    rootId: 0,
    entries: new Map<number, XrefEntry>(),
    objStms: new Map<number, ParsedObjStm>(),
  }
  const seenIds = new Set<number>()
  const seenOffsets = new Set<number>()
  const queue: number[] = []
  const initial = startXref(pdf)
  if (initial >= 0) queue.push(initial)

  while (queue.length > 0) {
    const cursor = queue.shift()!
    if (cursor < 0 || cursor >= pdf.length || seenOffsets.has(cursor)) continue
    seenOffsets.add(cursor)

    if (pdf.subarray(cursor, cursor + 4).toString('latin1') === 'xref') {
      let pos = skipSpace(pdf, cursor + 4)
      let trailer = ''
      while (pos < pdf.length) {
        pos = skipSpace(pdf, pos)
        const head = pdf.subarray(pos, Math.min(pdf.length, pos + 32)).toString('latin1')
        if (head.startsWith('trailer')) {
          const dictStart = pdf.indexOf(Buffer.from('<<'), pos)
          if (dictStart >= 0) trailer = readBalancedDict(pdf, dictStart).dict
          break
        }
        const section = /^(\d+)\s+(\d+)/.exec(head)
        if (!section) break
        const first = Number(section[1])
        const count = Number(section[2])
        pos += section[0].length
        for (let i = 0; i < count; i++) {
          pos = skipSpace(pdf, pos)
          const lf = pdf.indexOf(0x0a, pos)
          const end = lf >= 0 && lf - pos <= 22 ? lf + 1 : Math.min(pdf.length, pos + 20)
          const line = pdf.subarray(pos, end).toString('latin1')
          const entry = /^(\d{10})\s+\d{5}\s+([nf])/.exec(line)
          if (entry) {
            const id = first + i
            if (!seenIds.has(id)) {
              seenIds.add(id)
              if (entry[2] === 'n') store.entries.set(id, { kind: 'offset', offset: Number(entry[1]) })
            }
          }
          pos = end
        }
      }
      if (!store.rootId) store.rootId = Number(/\/Root\s+(\d+)\s+\d+\s+R/.exec(trailer)?.[1] ?? 0)
      const xrefStm = Number(/\/XRefStm\s+(\d+)/.exec(trailer)?.[1] ?? -1)
      const prev = Number(/\/Prev\s+(\d+)/.exec(trailer)?.[1] ?? -1)
      if (xrefStm >= 0) queue.unshift(xrefStm)
      if (prev >= 0) queue.push(prev)
      continue
    }

    // PDF 1.5+ binary cross-reference stream (/Type /XRef)
    const xrefObj = readObjectAtOffset(pdf, cursor, store)
    if (!/\/Type\s*\/XRef\b/.test(xrefObj.dict) || !xrefObj.stream) continue
    if (!store.rootId) store.rootId = Number(/\/Root\s+(\d+)\s+\d+\s+R/.exec(xrefObj.dict)?.[1] ?? 0)

    const wMatch = /\/W\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s*\]/.exec(xrefObj.dict)
    if (!wMatch) continue
    const w1 = Number(wMatch[1])
    const w2 = Number(wMatch[2])
    const w3 = Number(wMatch[3])
    const rowSize = w1 + w2 + w3
    if (rowSize <= 0) continue

    const decoded = decodeStream(xrefObj.stream, xrefObj.dict, rowSize)
    if (!decoded) continue

    const size = Number(/\/Size\s+(\d+)/.exec(xrefObj.dict)?.[1] ?? 0)
    const indexRaw = /\/Index\s*\[([\s\d]+)\]/.exec(xrefObj.dict)?.[1]
    const indexNums = indexRaw
      ? indexRaw.trim().split(/\s+/).map(Number).filter((n) => Number.isFinite(n))
      : size > 0
        ? [0, size]
        : []

    let rowOffset = 0
    for (let k = 0; k + 1 < indexNums.length; k += 2) {
      const first = indexNums[k]!
      const count = indexNums[k + 1]!
      for (let i = 0; i < count; i++) {
        if (rowOffset + rowSize > decoded.length) break
        const id = first + i
        const type = w1 === 0 ? 1 : readUIntBE(decoded, rowOffset, w1)
        const f2 = readUIntBE(decoded, rowOffset + w1, w2)
        const f3 = readUIntBE(decoded, rowOffset + w1 + w2, w3)
        rowOffset += rowSize
        if (seenIds.has(id)) continue
        seenIds.add(id)
        if (type === 1) store.entries.set(id, { kind: 'offset', offset: f2 })
        else if (type === 2) store.entries.set(id, { kind: 'objstm', stmId: f2, index: f3 })
      }
    }

    const xrefStm = Number(/\/XRefStm\s+(\d+)/.exec(xrefObj.dict)?.[1] ?? -1)
    const prev = Number(/\/Prev\s+(\d+)/.exec(xrefObj.dict)?.[1] ?? -1)
    if (xrefStm >= 0) queue.unshift(xrefStm)
    if (prev >= 0) queue.push(prev)
  }

  // Fallback when xref table/streams are missing or corrupt: scan top-level objects and any /Type /ObjStm containers.
  if (store.entries.size === 0 || !store.rootId) {
    const text = pdf.toString('latin1')
    const objRegex = /(?:^|[\r\n])\s*(\d+)\s+\d+\s+obj\b/g
    const stmIds: number[] = []
    for (const match of text.matchAll(objRegex)) {
      const id = Number(match[1])
      const offset = match.index + match[0].search(/\d/)
      if (!seenIds.has(id)) store.entries.set(id, { kind: 'offset', offset })
      const probe = text.slice(offset, offset + 256)
      if (/\/Type\s*\/ObjStm\b/.test(probe)) stmIds.push(id)
    }
    for (const stmId of stmIds) {
      const stm = readObjStm(store, stmId)
      if (!stm) continue
      let idx = 0
      for (const objId of stm.byId.keys()) {
        if (!store.entries.has(objId)) store.entries.set(objId, { kind: 'objstm', stmId, index: idx })
        idx += 1
      }
    }
    if (!store.rootId) {
      for (const id of store.entries.keys()) {
        const obj = readObjectById(store, id)
        if (/\/Type\s*\/Catalog\b/.test(obj.dict)) {
          store.rootId = id
          break
        }
      }
    }
  }

  return store
}

function startXref(pdf: Buffer): number {
  const marker = Buffer.from('startxref')
  const at = pdf.lastIndexOf(marker)
  if (at < 0) return -1
  const digits = /^(\d+)/.exec(pdf.subarray(at + marker.length, at + marker.length + 30).toString('latin1').trim())
  return digits ? Number(digits[1]) : -1
}

function skipSpace(pdf: Buffer, pos: number): number {
  while (pos < pdf.length && (pdf[pos] === 0x20 || pdf[pos] === 0x0a || pdf[pos] === 0x0d || pdf[pos] === 0x09)) pos++
  return pos
}

function readBalancedDict(pdf: Buffer, dictStart: number): { dict: string; end: number } {
  let i = dictStart
  let depth = 0
  for (; i < pdf.length - 1; i++) {
    if (pdf[i] === 0x3c && pdf[i + 1] === 0x3c) {
      depth++
      i++
      continue
    }
    if (pdf[i] === 0x3e && pdf[i + 1] === 0x3e) {
      depth--
      i += 2
      if (depth === 0) break
    }
  }
  return { dict: pdf.subarray(dictStart, i).toString('latin1'), end: i }
}

function resolveLength(store: PdfStore, dict: string): number | null {
  const indirect = /\/Length\s+(\d+)\s+\d+\s+R/.exec(dict)
  if (indirect) {
    return readScalarIntById(store, Number(indirect[1]))
  }
  const direct = /\/Length\s+(\d+)/.exec(dict)
  return direct ? Number(direct[1]) : null
}

function readScalarIntById(store: PdfStore, id: number): number | null {
  const entry = store.entries.get(id)
  if (!entry) return null
  if (entry.kind === 'offset') {
    const objAt = store.pdf.indexOf(Buffer.from('obj'), entry.offset)
    if (objAt < 0 || objAt - entry.offset > 40) return null
    const snippet = store.pdf.subarray(objAt + 3, Math.min(store.pdf.length, objAt + 40)).toString('latin1').trim()
    const num = /^(\d+)/.exec(snippet)
    return num ? Number(num[1]) : null
  }
  const obj = readObjectById(store, id)
  const num = /^(\d+)/.exec((obj.rawValue ?? '').trim())
  return num ? Number(num[1]) : null
}

function readObjStm(store: PdfStore, stmId: number): ParsedObjStm | null {
  const cached = store.objStms.get(stmId)
  if (cached) return cached
  const entry = store.entries.get(stmId)
  if (!entry || entry.kind !== 'offset') return null
  const stmObj = readObjectAtOffset(store.pdf, entry.offset, store)
  if (!stmObj.stream || !/\/Type\s*\/ObjStm\b/.test(stmObj.dict)) return null
  const decoded = decodeStream(stmObj.stream, stmObj.dict)
  if (!decoded) return null

  const first = Number(/\/First\s+(\d+)/.exec(stmObj.dict)?.[1] ?? 0)
  if (first <= 0 || first > decoded.length) return null
  const headerNums = decoded
    .subarray(0, first)
    .toString('latin1')
    .trim()
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n))

  const items: Array<{ id: number; rel: number; idx: number }> = []
  for (let i = 0; i + 1 < headerNums.length; i += 2) {
    items.push({ id: headerNums[i]!, rel: headerNums[i + 1]!, idx: i / 2 })
  }
  const sorted = [...items].sort((a, b) => a.rel - b.rel)
  const endByIdx = new Map<number, number>()
  for (let i = 0; i < sorted.length; i++) {
    const nextRel = i + 1 < sorted.length ? first + sorted[i + 1]!.rel : decoded.length
    endByIdx.set(sorted[i]!.idx, nextRel)
  }

  const byId = new Map<number, string>()
  const byIndex: string[] = []
  for (const item of items) {
    const start = first + item.rel
    const end = Math.max(start, Math.min(decoded.length, endByIdx.get(item.idx) ?? decoded.length))
    const body = decoded.subarray(start, end).toString('latin1').trim()
    byId.set(item.id, body)
    byIndex[item.idx] = body
  }

  const parsed = { byId, byIndex }
  store.objStms.set(stmId, parsed)
  return parsed
}

function readObjectById(store: PdfStore, id: number): PdfObject {
  const entry = store.entries.get(id)
  if (!entry) return { dict: '', stream: null }
  if (entry.kind === 'offset') {
    return readObjectAtOffset(store.pdf, entry.offset, store)
  }
  const stm = readObjStm(store, entry.stmId)
  if (!stm) return { dict: '', stream: null }
  const body = stm.byId.get(id) ?? stm.byIndex[entry.index] ?? ''
  if (!body) return { dict: '', stream: null }
  const dictIdx = body.indexOf('<<')
  if (dictIdx >= 0) {
    const buf = Buffer.from(body, 'latin1')
    return { dict: readBalancedDict(buf, dictIdx).dict, stream: null, rawValue: body }
  }
  return { dict: '', stream: null, rawValue: body }
}

function readObjectAtOffset(pdf: Buffer, offset: number, store: PdfStore): PdfObject {
  const obj = pdf.indexOf(Buffer.from('obj'), offset)
  if (obj < 0 || obj - offset > 40) return { dict: '', stream: null }
  const i = skipSpace(pdf, obj + 3)
  if (pdf[i] !== 0x3c || pdf[i + 1] !== 0x3c) {
    const endObj = pdf.indexOf(Buffer.from('endobj'), i)
    const rawValue = endObj >= 0 ? pdf.subarray(i, endObj).toString('latin1').trim() : ''
    return { dict: '', stream: null, rawValue }
  }
  const { dict, end: dictEnd } = readBalancedDict(pdf, i)
  const look = pdf.subarray(dictEnd, Math.min(pdf.length, dictEnd + 16)).toString('latin1')
  const streamAt = look.indexOf('stream')
  if (streamAt < 0) return { dict, stream: null }
  let start = dictEnd + streamAt + 'stream'.length
  if (pdf[start] === 0x0d) start++
  if (pdf[start] === 0x0a) start++
  const length = resolveLength(store, dict)
  if (length && length > 0 && start + length <= pdf.length) {
    return { dict, stream: pdf.subarray(start, start + length) }
  }
  const end = pdf.indexOf(Buffer.from('endstream'), start)
  if (end < 0) return { dict, stream: null }
  let dataEnd = end
  while (dataEnd > start && (pdf[dataEnd - 1] === 0x0a || pdf[dataEnd - 1] === 0x0d)) dataEnd--
  return { dict, stream: pdf.subarray(start, dataEnd) }
}
