import { deflateSync } from 'node:zlib'
import sharp from 'sharp'
import { extractPdfPages, extractPdfPageTree } from './pdf-page-images'
import { cutListeningScan, previewListeningPages } from './listening-scan'
import type { ListeningScanInput } from '@toeic/shared'

function singlePagePdf(jpeg: Buffer, rotate: number): Buffer {
  const chunks: Buffer[] = []
  const offsets = [0]
  const length = () => chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const push = (chunk: Buffer | string) => chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  const add = (chunk: Buffer | string) => {
    offsets.push(length())
    push(chunk)
  }
  push('%PDF-1.4\n')
  add('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  add('2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj\n')
  add(`3 0 obj\n<< /Type /Page /Parent 2 0 R /Rotate ${rotate} /MediaBox [0 0 40 80] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`)
  add(Buffer.concat([
    Buffer.from(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width 40 /Height 80 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
    jpeg,
    Buffer.from('\nendstream\nendobj\n'),
  ]))
  add('5 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n')
  add('6 0 obj\n<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length 4 >>\nstream\nxxxx\nendstream\nendobj\n')
  const xrefAt = length()
  let xref = 'xref\n0 7\n'
  xref += '0000000000 65535 f \n'
  for (let id = 1; id <= 6; id++) xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  xref += `trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`
  push(xref)
  return Buffer.concat(chunks)
}

function pdfWithCoverAndInheritedRotate(jpeg: Buffer): Buffer {
  const chunks: Buffer[] = []
  const offsets = [0]
  const length = () => chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const push = (chunk: Buffer | string) => chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  const add = (chunk: Buffer | string) => {
    offsets.push(length())
    push(chunk)
  }
  push('%PDF-1.4\n')
  add('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  add('2 0 obj\n<< /Type /Pages /Rotate 90 /Count 2 /Kids [3 0 R 4 0 R] >>\nendobj\n')
  // Page 1: text-only cover page without any JPEG XObject
  add('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 40 80] /Contents 5 0 R >>\nendobj\n')
  // Page 2: scanned JPEG using indirect /Length 7 0 R
  add('4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 40 80] /Resources << /XObject << /Im0 6 0 R >> >> /Contents 5 0 R >>\nendobj\n')
  add('5 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n')
  add(Buffer.concat([
    Buffer.from('6 0 obj\n<< /Type /XObject /Subtype /Image /Width 40 /Height 80 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length 7 0 R >>\nstream\n'),
    jpeg,
    Buffer.from('\nendstream\nendobj\n'),
  ]))
  add(`7 0 obj\n${jpeg.length}\nendobj\n`)
  const xrefAt = length()
  let xref = 'xref\n0 8\n'
  xref += '0000000000 65535 f \n'
  for (let id = 1; id <= 7; id++) xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  xref += `trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`
  push(xref)
  return Buffer.concat(chunks)
}

const draft = {
  code: 'YBM-LC-TEST-01',
  title: 'YBM Listening Test 1',
  durationSeconds: 2700,
  pages: [{ page: 1, rotationDegrees: 0 }],
  groups: [],
  questions: [],
  crops: [{ file: 'q001.jpg', page: 1, box: [0, 0, 1000, 500] as [number, number, number, number] }],
} as unknown as ListeningScanInput

describe('Listening PDF page cuts', () => {
  it('ignores an image that no page uses and reads the page rotation', async () => {
    const jpeg = await sharp({ create: { width: 40, height: 80, channels: 3, background: 'red' } }).jpeg().toBuffer()
    const pages = extractPdfPages(singlePagePdf(jpeg, 180))
    expect(pages).toHaveLength(1)
    expect(pages[0]?.rotate).toBe(180)
    expect(pages[0]?.data.equals(jpeg)).toBe(true)
  })

  it('cuts the box from the upright page', async () => {
    const jpeg = await sharp({ create: { width: 40, height: 80, channels: 3, background: 'navy' } }).jpeg().toBuffer()
    const images = await cutListeningScan(singlePagePdf(jpeg, 0), draft)
    const cut = images.get('q001.jpg')
    expect(cut?.[0]).toBe(0xff)
    const meta = await sharp(cut!).metadata()
    expect(meta.width).toBeLessThan(40)
    expect(meta.height).toBeGreaterThan(40)
  })

  it('preserves 1-based page numbers across text-only cover pages, inherited /Rotate, and indirect /Length', async () => {
    const jpeg = await sharp({ create: { width: 40, height: 80, channels: 3, background: 'teal' } }).jpeg().toBuffer()
    const pdf = pdfWithCoverAndInheritedRotate(jpeg)
    const tree = extractPdfPageTree(pdf)
    expect(tree.totalPages).toBe(2)
    expect(tree.pages).toHaveLength(1)
    expect(tree.pages[0]?.page).toBe(2)
    expect(tree.pages[0]?.rotate).toBe(90)

    const previews = await previewListeningPages(pdf)
    expect(previews).toHaveLength(2)

    const images = await cutListeningScan(pdf, {
      ...draft,
      crops: [{ file: 'q001.jpg', page: 2, kind: 'graphic', box: [0, 0, 1000, 1000] }],
    })
    expect(images.get('q001.jpg')?.[0]).toBe(0xff)
  })

  it('does not trim dark table headers on graphic crops or manual boxes', async () => {
    const darkHeaderPage = await sharp({ create: { width: 100, height: 100, channels: 3, background: '#111111' } })
      .composite([{ input: await sharp({ create: { width: 100, height: 70, channels: 3, background: '#ffffff' } }).png().toBuffer(), left: 0, top: 30 }])
      .jpeg()
      .toBuffer()
    const pdf = singlePagePdf(darkHeaderPage, 0)
    const images = await cutListeningScan(pdf, {
      ...draft,
      crops: [{ file: 'fig-q062.jpg', page: 1, kind: 'graphic', box: [0, 0, 1000, 1000] }],
    })
    const meta = await sharp(images.get('fig-q062.jpg')!).metadata()
    expect(meta.height).toBe(100)
  })

  it('clips /CropBox before applying /Rotate 180 on scanned pages', async () => {
    // 100x100 image: top half black (scanner margin), bottom-right quadrant blue, bottom-left quadrant red.
    // MediaBox [0 0 100 100], CropBox [0 0 100 50] keeps only the bottom half; Rotate 180 flips it so red ends up top-right.
    const pageImg = await sharp({ create: { width: 100, height: 100, channels: 3, background: '#000000' } })
      .composite([
        { input: await sharp({ create: { width: 50, height: 50, channels: 3, background: '#dc2626' } }).png().toBuffer(), left: 0, top: 50 },
        { input: await sharp({ create: { width: 50, height: 50, channels: 3, background: '#2563eb' } }).png().toBuffer(), left: 50, top: 50 },
      ])
      .jpeg({ quality: 95 })
      .toBuffer()

    const chunks: Buffer[] = []
    const offsets = [0]
    const len = () => chunks.reduce((s, c) => s + c.length, 0)
    const add = (c: Buffer | string) => {
      offsets.push(len())
      chunks.push(typeof c === 'string' ? Buffer.from(c) : c)
    }
    chunks.push(Buffer.from('%PDF-1.4\n'))
    add('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
    add('2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj\n')
    add('3 0 obj\n<< /Type /Page /Parent 2 0 R /Rotate 180 /MediaBox [0 0 100 100] /CropBox [0 0 100 50] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n')
    add(Buffer.concat([
      Buffer.from(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width 100 /Height 100 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pageImg.length} >>\nstream\n`),
      pageImg,
      Buffer.from('\nendstream\nendobj\n'),
    ]))
    add('5 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n')
    const xrefAt = len()
    let xref = 'xref\n0 6\n0000000000 65535 f \n'
    for (let id = 1; id <= 5; id++) xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
    xref += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`
    chunks.push(Buffer.from(xref))
    const pdf = Buffer.concat(chunks)

    const previews = await previewListeningPages(pdf)
    const previewMeta = await sharp(previews[0]!).metadata()
    expect(previewMeta.width).toBe(100)
    expect(previewMeta.height).toBe(50)

    const images = await cutListeningScan(pdf, {
      ...draft,
      crops: [{ file: 'q001.jpg', page: 1, kind: 'graphic', manual: true, box: [100, 600, 900, 900] }],
    })
    const { data, info } = await sharp(images.get('q001.jpg')!).raw().toBuffer({ resolveWithObject: true })
    const center = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 3
    expect(data[center]!).toBeGreaterThan(150) // Red channel dominates after CropBox + Rotate 180
    expect(data[center + 2]!).toBeLessThan(80)
  })

  it('composites multi-strip JPEG pages and white vector masks', async () => {
    const topStrip = await sharp({ create: { width: 100, height: 50, channels: 3, background: '#16a34a' } }).jpeg({ quality: 95 }).toBuffer()
    const bottomStrip = await sharp({ create: { width: 100, height: 50, channels: 3, background: '#2563eb' } }).jpeg({ quality: 95 }).toBuffer()
    const content = deflateSync(Buffer.from(
      'q 100 0 0 50 0 50 cm /Image1 Do Q\n' +
      'q 100 0 0 50 0 0 cm /Image2 Do Q\n' +
      'q 1 1 1 rg 75 75 20 20 re f Q\n',
    ))

    const chunks: Buffer[] = []
    const offsets = [0]
    const len = () => chunks.reduce((s, c) => s + c.length, 0)
    const add = (c: Buffer | string) => {
      offsets.push(len())
      chunks.push(typeof c === 'string' ? Buffer.from(c) : c)
    }
    chunks.push(Buffer.from('%PDF-1.4\n'))
    add('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
    add('2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj\n')
    add('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << /XObject << /Image1 4 0 R /Image2 5 0 R >> >> /Contents [6 0 R] >>\nendobj\n')
    add(Buffer.concat([
      Buffer.from(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width 100 /Height 50 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${topStrip.length} >>\nstream\n`),
      topStrip,
      Buffer.from('\nendstream\nendobj\n'),
    ]))
    add(Buffer.concat([
      Buffer.from(`5 0 obj\n<< /Type /XObject /Subtype /Image /Width 100 /Height 50 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bottomStrip.length} >>\nstream\n`),
      bottomStrip,
      Buffer.from('\nendstream\nendobj\n'),
    ]))
    add(Buffer.concat([
      Buffer.from(`6 0 obj\n<< /Filter /FlateDecode /Length ${content.length} >>\nstream\n`),
      content,
      Buffer.from('\nendstream\nendobj\n'),
    ]))
    const xrefAt = len()
    let xref = 'xref\n0 7\n0000000000 65535 f \n'
    for (let id = 1; id <= 6; id++) xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
    xref += `trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`
    chunks.push(Buffer.from(xref))
    const pdf = Buffer.concat(chunks)

    const previews = await previewListeningPages(pdf)
    const meta = await sharp(previews[0]!).metadata()
    expect(meta.width).toBe(400)
    expect(meta.height).toBe(400)

    const images = await cutListeningScan(pdf, {
      ...draft,
      crops: [
        { file: 'bottom.jpg', page: 1, kind: 'graphic', manual: true, box: [600, 100, 900, 400] },
        { file: 'masked.jpg', page: 1, kind: 'graphic', manual: true, box: [100, 800, 200, 900] },
      ],
    })
    const bot = await sharp(images.get('bottom.jpg')!).raw().toBuffer({ resolveWithObject: true })
    const bMid = (Math.floor(bot.info.height / 2) * bot.info.width + Math.floor(bot.info.width / 2)) * 3
    expect(bot.data[bMid + 2]!).toBeGreaterThan(150) // Bottom strip is blue

    const masked = await sharp(images.get('masked.jpg')!).raw().toBuffer({ resolveWithObject: true })
    const mMid = (Math.floor(masked.info.height / 2) * masked.info.width + Math.floor(masked.info.width / 2)) * 3
    expect(masked.data[mMid]!).toBeGreaterThan(240)
    expect(masked.data[mMid + 1]!).toBeGreaterThan(240)
    expect(masked.data[mMid + 2]!).toBeGreaterThan(240)
  })

  it('decodes PDF 1.5+ /Type /XRef streams (with PNG Predictor 12 + /Prev) and /Type /ObjStm pages', async () => {
    const img1 = await sharp({ create: { width: 40, height: 80, channels: 3, background: '#16a34a' } }).jpeg().toBuffer()
    const img2 = await sharp({ create: { width: 40, height: 80, channels: 3, background: '#2563eb' } }).jpeg().toBuffer()

    // Pack Catalog (1), Pages child (3), Page 1 (4), Page 2 (5), Resources 1 (6), Resources 2 (7) inside ObjStm (10)
    const compressedObjs: Array<[number, string]> = [
      [1, '<< /Type /Catalog /Pages 2 0 R >>'],
      [3, '<< /Type /Pages /Parent 2 0 R /Count 2 /Kids [ 4 0 R 5 0 R ] >>'],
      [4, '<< /Type /Page /Parent 3 0 R /MediaBox [0 0 40 80] /Resources 6 0 R >>'],
      [5, '<< /Type /Page /Parent 3 0 R /MediaBox [0 0 40 80] /Rotate 180 /Resources 7 0 R >>'],
      [6, '<< /XObject << /Im1 8 0 R >> >>'],
      [7, '<< /XObject << /Im2 9 0 R >> >>'],
    ]
    let header = ''
    let body = ''
    for (const [id, text] of compressedObjs) {
      header += `${id} ${body.length} `
      body += `${text}\n`
    }
    const objStmRaw = Buffer.from(`${header}${body}`, 'latin1')
    const objStmFirst = Buffer.byteLength(header, 'latin1')
    const objStmCompressed = deflateSync(objStmRaw)

    const chunks: Buffer[] = []
    const offsets = new Map<number, number>()
    const len = () => chunks.reduce((s, c) => s + c.length, 0)
    const addObj = (id: number, content: Buffer | string) => {
      offsets.set(id, len())
      chunks.push(typeof content === 'string' ? Buffer.from(content, 'latin1') : content)
    }

    chunks.push(Buffer.from('%PDF-1.5\n'))
    // Top-level JPEG XObjects (8, 9) and ObjStm (10)
    addObj(8, Buffer.concat([
      Buffer.from(`8 0 obj\n<< /Type /XObject /Subtype /Image /Width 40 /Height 80 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img1.length} >>\nstream\n`),
      img1,
      Buffer.from('\nendstream\nendobj\n'),
    ]))
    addObj(9, Buffer.concat([
      Buffer.from(`9 0 obj\n<< /Type /XObject /Subtype /Image /Width 40 /Height 80 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img2.length} >>\nstream\n`),
      img2,
      Buffer.from('\nendstream\nendobj\n'),
    ]))
    addObj(10, Buffer.concat([
      Buffer.from(`10 0 obj\n<< /Type /ObjStm /N ${compressedObjs.length} /First ${objStmFirst} /Filter /FlateDecode /Length ${objStmCompressed.length} >>\nstream\n`),
      objStmCompressed,
      Buffer.from('\nendstream\nendobj\n'),
    ]))

    // Base /Type /XRef stream (11) encoded with PNG Up predictor (Predictor 12, Columns 7, W [1 4 2])
    const rows: Array<[number, number, number]> = [
      [0, 0, 65535], // 0
      [2, 10, 0],    // 1 (ObjStm 10, idx 0)
      [1, 0, 0],     // 2 (placeholder overridden in incremental xref)
      [2, 10, 1],    // 3
      [2, 10, 2],    // 4
      [2, 10, 3],    // 5
      [2, 10, 4],    // 6
      [2, 10, 5],    // 7
      [1, offsets.get(8)!, 0],
      [1, offsets.get(9)!, 0],
      [1, offsets.get(10)!, 0],
    ]
    const rawTable = Buffer.alloc(rows.length * 7)
    rows.forEach(([t, f2, f3], idx) => {
      const off = idx * 7
      rawTable[off] = t
      rawTable.writeUInt32BE(f2, off + 1)
      rawTable.writeUInt16BE(f3, off + 5)
    })
    const pngUp = Buffer.alloc(rows.length * 8)
    for (let r = 0; r < rows.length; r++) {
      pngUp[r * 8] = 2 // PNG Up filter
      for (let c = 0; c < 7; c++) {
        const up = r > 0 ? rawTable[(r - 1) * 7 + c]! : 0
        pngUp[r * 8 + 1 + c] = (rawTable[r * 7 + c]! - up) & 255
      }
    }
    const baseXrefStream = deflateSync(pngUp)
    const prevXrefOffset = len()
    addObj(11, Buffer.concat([
      Buffer.from(`11 0 obj\n<< /Type /XRef /Size 12 /W [1 4 2] /DecodeParms << /Columns 7 /Predictor 12 >> /Filter /FlateDecode /Root 1 0 R /Length ${baseXrefStream.length} >>\nstream\n`),
      baseXrefStream,
      Buffer.from('\nendstream\nendobj\n'),
    ]))

    // Incremental update: root /Pages (2) + incremental /Type /XRef (12) pointing /Prev -> 11
    addObj(2, '2 0 obj\n<< /Type /Pages /Count 2 /Kids [ 3 0 R ] >>\nendobj\n')
    const incTable = Buffer.alloc(14)
    incTable[0] = 1
    incTable.writeUInt32BE(offsets.get(2)!, 1)
    const incXrefOffset = len()
    incTable[7] = 1
    incTable.writeUInt32BE(incXrefOffset, 8)
    const incXrefStream = deflateSync(incTable)
    addObj(12, Buffer.concat([
      Buffer.from(`12 0 obj\n<< /Type /XRef /Size 13 /Index [2 1 12 1] /W [1 4 2] /Filter /FlateDecode /Root 1 0 R /Prev ${prevXrefOffset} /Length ${incXrefStream.length} >>\nstream\n`),
      incXrefStream,
      Buffer.from('\nendstream\nendobj\n'),
    ]))
    chunks.push(Buffer.from(`startxref\n${incXrefOffset}\n%%EOF\n`))
    const pdf = Buffer.concat(chunks)

    const tree = extractPdfPageTree(pdf)
    expect(tree.totalPages).toBe(2)
    expect(tree.pages.map((p) => `${p.page}:${p.rotate}`)).toEqual(['1:0', '2:180'])

    const previews = await previewListeningPages(pdf)
    expect(previews).toHaveLength(2)

    const images = await cutListeningScan(pdf, {
      ...draft,
      crops: [
        { file: 'q001.jpg', page: 1, kind: 'photo', box: [0, 0, 1000, 1000] },
        { file: 'q002.jpg', page: 2, kind: 'photo', box: [0, 0, 1000, 1000] },
      ],
    })
    expect(images.get('q001.jpg')?.[0]).toBe(0xff)
    expect(images.get('q002.jpg')?.[0]).toBe(0xff)
  })
})
