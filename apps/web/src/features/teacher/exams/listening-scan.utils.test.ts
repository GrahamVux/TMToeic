import { cleanJsonText, listeningScanSchema, mergeListeningScans, normalizeListeningScan } from '@toeic/shared'
import { describe, expect, it } from 'vitest'
import guide from '../../../../public/ybm-lc-gemini-chat.json'
import { listeningScanProblems, listeningScanWarnings, parseExamJsonInput } from './listening-scan.utils'

describe('listening-scan.utils', () => {
  it('strips BOM and markdown fences before parsing Gemini JSON', () => {
    const raw = `\uFEFF\`\`\`json
    {
      "code": "YBM-TEST-01",
      "title": "YBM Listening Test 1",
      "groups": [],
      "questions": [
        {
          "number": 1,
          "partCode": "PART_1",
          "prompt": null,
          "groupKey": "",
          "imageFile": "q001.jpg",
          "answer": "(b)",
          "options": [
            { "key": "A", "text": "" },
            { "key": "B", "text": "" },
            { "key": "C", "text": "" },
            { "key": "D", "text": "" }
          ]
        }
      ],
      "crops": [{ "file": "q001.jpg", "page": 2, "kind": "photo", "questionNumbers": [1], "box": [50, 50, 450, 950] }]
    }
    \`\`\``
    expect(cleanJsonText(raw).startsWith('{')).toBe(true)
    const parsed = parseExamJsonInput(raw, 'LISTENING')
    expect(parsed.ok).toBe(true)
    if (parsed.ok && parsed.kind === 'scan') {
      expect(parsed.draft.questions[0]?.answer).toBe('B')
      expect(parsed.draft.questions[0]?.groupKey).toBeUndefined()
    }
  })

  it('rejects uploading the Gemini guide file as an exam JSON', () => {
    const parsed = parseExamJsonInput(JSON.stringify(guide), 'LISTENING')
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.error).toContain('file hướng dẫn')
    }
  })

  it('validates that the public ybm-lc-gemini-chat.json example satisfies listeningScanSchema', () => {
    const parsed = listeningScanSchema.safeParse(guide.example)
    expect(parsed.success).toBe(true)
  })

  it('deduplicates Part 3 graphic onto the group and warns when a graphic question misses an image', () => {
    const base = normalizeListeningScan(
      listeningScanSchema.parse({
        code: 'YBM-T2',
        title: 'YBM Test 2',
        continued: true,
        nextNumber: 65,
        groups: [{ key: 'q62-64', partCode: 'PART_3', imageFile: null }],
        questions: [
          {
            number: 62,
            partCode: 'PART_3',
            prompt: 'Look at the graphic. Where is the office?',
            groupKey: 'q62-64',
            answer: 'A',
            options: [
              { key: 'A', text: '(A) Floor 1' },
              { key: 'B', text: '(B) Floor 2' },
              { key: 'C', text: '(C) Floor 3' },
              { key: 'D', text: '(D) Floor 4' },
            ],
          },
        ],
        crops: [],
      }),
    )

    expect(base.questions[0]?.options[0]?.text).toBe('Floor 1')
    expect(listeningScanWarnings(base).some((w) => w.includes('q62-64') && w.includes('Look at the graphic'))).toBe(true)
    expect(listeningScanProblems(base, 10).some((p) => p.includes('65'))).toBe(true)

    const part2 = listeningScanSchema.parse({
      code: 'YBM-T2',
      title: 'YBM Test 2',
      continued: false,
      nextNumber: null,
      groups: [{ key: 'q65-67', partCode: 'PART_3', imageFile: 'fig-q065.jpg' }],
      questions: [
        {
          number: 65,
          partCode: 'PART_3',
          prompt: 'What is shown?',
          groupKey: 'q65-67',
          imageFile: 'fig-q065.jpg',
          answer: 'B',
          options: [
            { key: 'A', text: 'A chart' },
            { key: 'B', text: 'A table' },
            { key: 'C', text: 'A map' },
            { key: 'D', text: 'A sign' },
          ],
        },
      ],
      crops: [{ file: 'fig-q065.jpg', page: 10, kind: 'graphic', questionNumbers: [65, 66, 67], box: [80, 100, 420, 900] }],
    })

    const merged = mergeListeningScans(base, part2)
    expect(merged.continued).toBe(false)
    expect(merged.questions).toHaveLength(2)
    expect(merged.groups.find((g) => g.key === 'q65-67')?.imageFile).toBe('fig-q065.jpg')
    expect(merged.questions.find((q) => q.number === 65)?.imageFile).toBeUndefined()
  })

  it('repairs printed duplicate option keys in top-to-bottom order and fills graphic group instructions', () => {
    const normalized = normalizeListeningScan(
      listeningScanSchema.parse({
        code: 'YBM-LC-TEST-06',
        title: 'YBM Listening Test 6',
        groups: [{ key: 'q62-64', partCode: 'PART_3', instructions: '', imageFile: null }],
        questions: [
          {
            number: 37,
            partCode: 'PART_3',
            groupKey: 'q35-37',
            prompt: 'What does the woman mention?',
            answer: 'B',
            options: [
              { key: 'A', text: '(A) A time limit' },
              { key: 'C', text: '(C) An additional fee' },
              { key: 'D', text: '(D) Some care instructions' },
              { key: 'D', text: '(D) Some roadwork' },
            ],
          },
          {
            number: 64,
            partCode: 'PART_3',
            groupKey: 'q62-64',
            prompt: 'Look at the graphic. Where is the event?',
            imageFile: 'fig-q062.jpg',
            answer: 'A',
            options: [
              { key: 'A', text: 'Room 101' },
              { key: 'B', text: 'Room 102' },
              { key: 'C', text: 'Room 103' },
              { key: 'D', text: 'Room 104' },
            ],
          },
        ],
        crops: [{ file: 'fig-q062.jpg', page: 7, kind: 'graphic', questionNumbers: [62, 63, 64], box: [90, 510, 410, 910] }],
      }),
    )

    const q37 = normalized.questions.find((q) => q.number === 37)
    expect(q37?.options.map((o) => `${o.key}:${o.text}`)).toEqual([
      'A:A time limit',
      'B:An additional fee',
      'C:Some care instructions',
      'D:Some roadwork',
    ])
    expect(normalized.groups.find((g) => g.key === 'q35-37')?.instructions).toBe('Questions 35 through 37 refer to the following conversation.')
    expect(normalized.groups.find((g) => g.key === 'q62-64')?.instructions).toBe('Questions 62 through 64 refer to the following conversation and graphic.')
    expect(listeningScanProblems(normalized, 11)).toEqual([])
  })
})
