import type { INestApplication } from '@nestjs/common'
import { CSRF_HEADER, CSRF_HEADER_VALUE, ERROR_CODES } from '@toeic/shared'
import { eq } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { DB, type Db } from '../db/database.module'
import { assignmentVocabSubmissions, attempts, vocabEntries, vocabSets, vocabUnits } from '../db/schema'
import { and } from 'drizzle-orm'
import { ADMIN, client, createTestApp, login, type TestClient } from '../test/test-app'

const P5 = [{ partCode: 'PART_5', questionStart: 1, questionEnd: 3 }]

function authored(code: string) {
  return {
    code,
    title: `Homework ${code}`,
    durationSeconds: 600,
    parts: P5,
    publish: true,
    groups: [],
    questions: P5.flatMap((p) =>
      Array.from({ length: p.questionEnd - p.questionStart + 1 }, (_, i) => {
        const number = p.questionStart + i
        return {
          partCode: p.partCode,
          number,
          prompt: `Q${number}`,
          options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `${key}${number}`, correct: key === 'A' })),
        }
      }),
    ),
  }
}

describe('Assignments (e2e)', () => {
  let app: INestApplication
  let db: Db
  let admin: TestClient
  let student: TestClient
  let studentId: string
  let other: TestClient
  let seq = 0

  async function newStudent(name: string): Promise<{ c: TestClient; id: string }> {
    const created = await admin.post('/users/students').send({ fullName: name })
    const id = created.body.user.id as string
    const code = created.body.user.studentCode as string
    const temp = created.body.temporaryPassword as string
    const { c } = await login(app, code, temp)
    expect((await c.post('/auth/change-password').send({ currentPassword: temp, newPassword: 'StudentPass99' })).status).toBe(200)
    return { c, id }
  }

  beforeAll(async () => {
    app = await createTestApp()
    db = app.get(DB)
    const a = await login(app, ADMIN.username, ADMIN.password)
    await a.c.post('/auth/change-password').send({ currentPassword: ADMIN.password, newPassword: 'AdminPass123' })
    admin = a.c
    const s1 = await newStudent('Học viên A')
    student = s1.c
    studentId = s1.id
    const s2 = await newStudent('Học viên B')
    other = s2.c
  })

  afterAll(() => app.close())

  it('imports an authored exam into the bank, assigns selected parts, student can sit it', async () => {
    const code = `GV-ASG-${++seq}-${Date.now()}`
    const imported = await admin.post('/exams/import-authored').send(authored(code))
    expect(imported.status).toBe(201)
    expect(imported.body.status).toBe('PUBLISHED')
    expect(imported.body.parts.map((p: { code: string }) => p.code)).toEqual(['PART_5'])

    const due = new Date(Date.now() + 86_400_000).toISOString()
    const created = await admin.post('/assignments').send({
      title: 'Part 5 tuần này',
      examId: imported.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 300,
      dueAt: due,
      studentIds: [studentId],
      publish: true,
    })
    expect(created.status).toBe(201)
    expect(created.body.studentCount).toBe(1)
    expect(created.body.parts[0].questionCount).toBe(3)

    const mine = await student.get('/assignments')
    expect(mine.status).toBe(200)
    const row = (mine.body as Array<{ title: string; id: string }>).find((x) => x.title === 'Part 5 tuần này')
    expect(row).toBeTruthy()

    const start = await student.post(`/assignments/${created.body.id}/start`).send({})
    expect(start.status).toBe(200)
    expect(start.body.assignmentId).toBe(created.body.id)
    expect(start.body.totalQuestions).toBe(3)

    const resume = await student.post(`/assignments/${created.body.id}/start`).send({})
    expect(resume.status).toBe(200)
    expect(resume.body.id).toBe(start.body.id)

    const blocked = await other.post(`/assignments/${created.body.id}/start`).send({})
    expect(blocked.status).toBe(403)

    const listAdmin = await admin.get(`/assignments/${created.body.id}`)
    expect(listAdmin.status).toBe(200)
    expect(listAdmin.body.students).toHaveLength(1)
    expect(listAdmin.body.students[0]).toMatchObject({
      studentId,
      status: 'IN_PROGRESS',
      correctCount: null,
      totalScore: null,
    })

    const player = await student.get(`/attempts/${start.body.id}`)
    expect(player.status).toBe(200)
    const qs = player.body.questions as Array<{ id: string }>
    expect(qs).toHaveLength(3)
    for (const q of qs) {
      const saved = await student.agent
        .put(`/api/v1/attempts/${start.body.id}/answers/${q.id}`)
        .set(CSRF_HEADER, CSRF_HEADER_VALUE)
        .send({ selectedKey: 'A' })
      expect(saved.status).toBe(200)
    }
    expect((await student.post(`/attempts/${start.body.id}/submit`)).status).toBe(200)

    const scored = await admin.get(`/assignments/${created.body.id}`)
    expect(scored.body.students[0]).toMatchObject({
      studentId,
      status: 'COMPLETED',
      correctCount: 3,
      totalQuestions: 3,
      totalScore: null,
    })
    expect(scored.body.submittedCount).toBe(1)
  })

  it('rejects assigning unpublished exams and unknown parts', async () => {
    const draft = await admin.post('/exams').send({
      code: `GV-DRAFT-${++seq}-${Date.now()}`,
      title: 'Draft only',
      durationSeconds: 600,
      parts: P5,
    })
    expect(draft.status).toBe(201)
    const res = await admin.post('/assignments').send({
      title: 'Không được giao',
      examId: draft.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 300,
    })
    expect(res.status).toBe(400)

    const code = `GV-ASG-${++seq}-${Date.now()}`
    const imported = await admin.post('/exams/import-authored').send(authored(code))
    const badPart = await admin.post('/assignments').send({
      title: 'Sai part',
      examId: imported.body.id,
      partCodes: ['PART_1'],
      durationSeconds: 300,
    })
    expect(badPart.status).toBe(400)
  })

  it('does not let a student start after due date', async () => {
    const code = `GV-ASG-${++seq}-${Date.now()}`
    const imported = await admin.post('/exams/import-authored').send(authored(code))
    const created = await admin.post('/assignments').send({
      title: 'Hết hạn',
      examId: imported.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 300,
      dueAt: new Date(Date.now() - 1000).toISOString(),
    })
    expect(created.status).toBe(201)
    const start = await student.post(`/assignments/${created.body.id}/start`).send({})
    expect(start.status).toBe(403)
    expect(start.body.error.code).toBe(ERROR_CODES.FORBIDDEN)
  })

  it('scores a sitting as soon as the clock runs out, even if the student never submits', async () => {
    const code = `GV-ASG-${++seq}-${Date.now()}`
    const imported = await admin.post('/exams/import-authored').send(authored(code))
    const created = await admin.post('/assignments').send({
      title: 'Hết giờ vẫn có điểm',
      examId: imported.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 600,
      studentIds: [studentId],
    })
    expect(created.status).toBe(201)
    const start = await student.post(`/assignments/${created.body.id}/start`).send({})
    expect(start.status).toBe(200)
    await db.update(attempts).set({ deadlineAt: new Date(Date.now() - 60_000) }).where(eq(attempts.id, start.body.id as string))

    const detail = await admin.get(`/assignments/${created.body.id}`)
    expect(detail.status).toBe(200)
    expect(detail.body.students[0]).toMatchObject({ status: 'COMPLETED', correctCount: 0, totalQuestions: 3 })
    expect(detail.body.submittedCount).toBe(1)
  })

  async function sit(c: TestClient, assignmentId: string, keyFor: (n: number) => string) {
    const start = await c.post(`/assignments/${assignmentId}/start`).send({})
    expect(start.status).toBe(200)
    const player = await c.get(`/attempts/${start.body.id}`)
    const qs = player.body.questions as Array<{ id: string; number: number }>
    for (const q of qs) {
      const saved = await c.agent
        .put(`/api/v1/attempts/${start.body.id}/answers/${q.id}`)
        .set(CSRF_HEADER, CSRF_HEADER_VALUE)
        .send({ selectedKey: keyFor(q.number) })
      expect(saved.status).toBe(200)
    }
    expect((await c.post(`/attempts/${start.body.id}/submit`)).status).toBe(200)
  }

  it('exports the class workbook only after every student finishes a full paper', async () => {
    const code = `GV-ASG-${++seq}-${Date.now()}`
    const imported = await admin.post('/exams/import-authored').send(authored(code))
    const hoa = await newStudent('Hoa')
    const lan = await newStudent('Lan')
    const created = await admin.post('/assignments').send({
      title: 'Bo de chot',
      examId: imported.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 600,
      studentIds: [studentId, hoa.id, lan.id],
    })
    expect(created.status).toBe(201)
    expect(created.body.wholeExam).toBe(true)
    const id = created.body.id as string

    const early = await admin.get(`/assignments/${id}/report`)
    expect(early.status).toBe(409)
    expect(early.body.error.message).toContain('chưa hoàn thành')
    expect((await student.get(`/assignments/${id}/report`)).status).toBe(403)

    await sit(student, id, (n) => (n === 1 ? 'B' : 'A'))
    expect((await admin.get(`/assignments/${id}/report`)).status).toBe(409)
    await sit(hoa.c, id, () => 'B')
    await sit(lan.c, id, () => 'B')

    const res = await admin
      .get(`/assignments/${id}/report`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
        response.on('end', () => callback(null, Buffer.concat(chunks)))
      })
    expect(res.status).toBe(200)
    expect(res.headers['content-disposition']).toContain('ket-qua-bo-de-chot.xlsx')

    const book = new ExcelJS.Workbook()
    await book.xlsx.load(res.body)
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(
      expect.arrayContaining(['Tổng Hợp Lớp', 'Câu Sai Chung (>2 Bạn)', 'Học viên A', 'Hoa', 'Lan', 'Thang Điểm ETS']),
    )
    const summary = book.getWorksheet('Tổng Hợp Lớp')
    expect(summary?.getCell(4, 1).value).toBe('Học viên')
    expect(summary?.getCell(4, 2).value).toBe('Part 5 (3c)')
    const wrong = book.getWorksheet('Câu Sai Chung (>2 Bạn)')
    const wrongNumbers = wrong?.getColumn(1).values.map((value) => String(value ?? '')) ?? []
    expect(wrongNumbers).toContain('1')
    expect(wrongNumbers).not.toContain('2')
    const detail = book.getWorksheet('Hoa')
    expect(String(detail?.getCell(1, 1).value)).toContain('Hoa')
  })

  it('refuses the workbook when the assignment is only part of the exam', async () => {
    const code = `GV-ASG-${++seq}-${Date.now()}`
    const parts = [
      { partCode: 'PART_5', questionStart: 1, questionEnd: 2 },
      { partCode: 'PART_6', questionStart: 3, questionEnd: 4 },
    ]
    const imported = await admin.post('/exams/import-authored').send({
      ...authored(code),
      parts,
      questions: parts.flatMap((p) =>
        Array.from({ length: p.questionEnd - p.questionStart + 1 }, (_, i) => {
          const number = p.questionStart + i
          return {
            partCode: p.partCode,
            number,
            prompt: `Q${number}`,
            options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `${key}${number}`, correct: key === 'A' })),
          }
        }),
      ),
    })
    expect(imported.status).toBe(201)
    const created = await admin.post('/assignments').send({
      title: 'Chi part 5',
      examId: imported.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 300,
      studentIds: [studentId],
    })
    expect(created.body.wholeExam).toBe(false)
    await sit(student, created.body.id as string, () => 'A')
    const res = await admin.get(`/assignments/${created.body.id}/report`)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toContain('cả bộ đề')
  })

  it('updates due date, closes, reopens, returns classes, and deletes an assignment', async () => {
    const cls = await admin.post('/classes').send({ name: `Lớp Test ${++seq}-${Date.now()}` })
    expect(cls.status).toBe(201)
    const classId = cls.body.id as string
    const s2 = await newStudent('Học viên Lớp')
    expect(
      (
        await admin.agent
          .put('/api/v1/classes/members')
          .set(CSRF_HEADER, CSRF_HEADER_VALUE)
          .send({ userId: studentId, classId })
      ).status,
    ).toBe(200)
    expect(
      (
        await admin.agent
          .put('/api/v1/classes/members')
          .set(CSRF_HEADER, CSRF_HEADER_VALUE)
          .send({ userId: s2.id, classId })
      ).status,
    ).toBe(200)

    const imported = await admin.post('/exams/import-authored').send(authored(`GV-MGT-${++seq}-${Date.now()}`))
    expect(imported.status).toBe(201)

    const pastDue = new Date(Date.now() - 60_000).toISOString()
    const created = await admin.post('/assignments').send({
      title: 'Quản lý bài tập',
      examId: imported.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 300,
      dueAt: pastDue,
      studentIds: [studentId, s2.id],
    })
    expect(created.status).toBe(201)
    const id = created.body.id as string

    const listed = await admin.get('/assignments')
    expect(listed.status).toBe(200)
    const item = (listed.body as Array<{ id: string; classes?: Array<{ id: string; name: string }>; audioReady?: boolean }>).find((x) => x.id === id)
    expect(item?.classes).toEqual([{ id: classId, name: cls.body.name }])
    expect(item?.audioReady).toBe(true)

    expect((await student.post(`/assignments/${id}/start`).send({})).status).toBe(403)

    const nextDue = new Date(Date.now() + 86_400_000).toISOString()
    const extended = await admin.agent
      .patch(`/api/v1/assignments/${id}`)
      .set(CSRF_HEADER, CSRF_HEADER_VALUE)
      .send({ dueAt: nextDue })
    expect(extended.status).toBe(200)
    expect(new Date(extended.body.dueAt as string).getTime()).toBeGreaterThan(Date.now())

    expect((await student.post(`/assignments/${id}/start`).send({})).status).toBe(200)

    const closed = await admin.post(`/assignments/${id}/close`).send({})
    expect(closed.status).toBe(200)
    expect(closed.body.status).toBe('CLOSED')
    expect((await s2.c.post(`/assignments/${id}/start`).send({})).status).toBe(403)

    const reopened = await admin.post(`/assignments/${id}/reopen`).send({})
    expect(reopened.status).toBe(200)
    expect(reopened.body.status).toBe('PUBLISHED')
    expect((await s2.c.post(`/assignments/${id}/start`).send({})).status).toBe(200)

    const deleted = await admin.agent.delete(`/api/v1/assignments/${id}`).set(CSRF_HEADER, CSRF_HEADER_VALUE)
    expect(deleted.status).toBe(204)
    expect((await admin.get(`/assignments/${id}`)).status).toBe(404)
  })

  it('assigns homework to one or multiple classes via classIds', async () => {
    const clsA = await admin.post('/classes').send({ name: `Lớp A ${++seq}-${Date.now()}` })
    const clsB = await admin.post('/classes').send({ name: `Lớp B ${++seq}-${Date.now()}` })
    expect(clsA.status).toBe(201)
    expect(clsB.status).toBe(201)

    const hv1 = await newStudent('HV Lớp A')
    const hv2 = await newStudent('HV Lớp B')
    const hv3 = await newStudent('HV Chưa Xếp Lớp')

    expect(
      (
        await admin.agent
          .put('/api/v1/classes/members')
          .set(CSRF_HEADER, CSRF_HEADER_VALUE)
          .send({ userId: hv1.id, classId: clsA.body.id })
      ).status,
    ).toBe(200)
    expect(
      (
        await admin.agent
          .put('/api/v1/classes/members')
          .set(CSRF_HEADER, CSRF_HEADER_VALUE)
          .send({ userId: hv2.id, classId: clsB.body.id })
      ).status,
    ).toBe(200)

    const imported = await admin.post('/exams/import-authored').send(authored(`GV-CLS-${++seq}-${Date.now()}`))
    expect(imported.status).toBe(201)

    const singleClass = await admin.post('/assignments').send({
      title: 'Giao 1 lớp A',
      examId: imported.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 300,
      classIds: [clsA.body.id],
    })
    expect(singleClass.status).toBe(201)
    expect(singleClass.body.studentCount).toBe(1)
    expect(singleClass.body.classes).toEqual([{ id: clsA.body.id, name: clsA.body.name }])
    expect((await hv1.c.post(`/assignments/${singleClass.body.id}/start`).send({})).status).toBe(200)
    expect((await hv2.c.post(`/assignments/${singleClass.body.id}/start`).send({})).status).toBe(403)
    expect((await hv3.c.post(`/assignments/${singleClass.body.id}/start`).send({})).status).toBe(403)

    const multiClass = await admin.post('/assignments').send({
      title: 'Giao 2 lớp A và B',
      examId: imported.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 300,
      classIds: [clsA.body.id, clsB.body.id],
    })
    expect(multiClass.status).toBe(201)
    expect(multiClass.body.studentCount).toBe(2)
    expect(multiClass.body.classes).toHaveLength(2)
    expect((await hv1.c.post(`/assignments/${multiClass.body.id}/start`).send({})).status).toBe(200)
    expect((await hv2.c.post(`/assignments/${multiClass.body.id}/start`).send({})).status).toBe(200)
    expect((await hv3.c.post(`/assignments/${multiClass.body.id}/start`).send({})).status).toBe(403)

    const fillClass = await admin.post('/assignments/fill').send({
      title: 'Điền từ lớp A',
      durationSeconds: 300,
      classIds: [clsA.body.id],
      items: [{ prompt: 'We ___ the contract.', answers: ['signed'] }],
    })
    expect(fillClass.status).toBe(201)
    expect(fillClass.body.studentCount).toBe(1)
  })
})

describe('Assignment audio and sheet images', () => {
  let app: INestApplication
  let admin: TestClient
  let student: TestClient
  let studentId: string
  const storage = {
    enabled: true,
    bucket: 'toeic-content',
    signedGetUrl: (key: string) => Promise.resolve(`https://r2.test/${key}?sig=fake`),
    putObject: () => Promise.resolve(),
    deleteObject: () => Promise.resolve(),
  }

  beforeAll(async () => {
    app = await createTestApp({}, { storage })
    const a = await login(app, ADMIN.username, ADMIN.password)
    await a.c.post('/auth/change-password').send({ currentPassword: ADMIN.password, newPassword: 'AdminPass123' })
    admin = a.c
    const created = await admin.post('/users/students').send({ fullName: 'Nghe Bài Tập' })
    studentId = created.body.user.id as string
    const { c } = await login(app, created.body.user.studentCode as string, created.body.temporaryPassword as string)
    await c.post('/auth/change-password').send({ currentPassword: created.body.temporaryPassword, newPassword: 'StudentPass99' })
    student = c
  })
  afterAll(() => app.close())

  function postRaw(id: string, kind: 'audio/file' | 'images', type: string, name: string, body: Buffer) {
    return admin.agent
      .post(`/api/v1/assignments/${id}/${kind}?filename=${encodeURIComponent(name)}`)
      .set(CSRF_HEADER, CSRF_HEADER_VALUE)
      .set('content-type', type)
      .send(body)
  }

  it('attaches a listening file and exam photos that the student hears and sees', async () => {
    const exam = await admin.post('/exams/import-authored').send({
      code: `GV-MEDIA-${Date.now()}`,
      title: 'Part 2 có file',
      durationSeconds: 600,
      publish: true,
      parts: [{ partCode: 'PART_2', questionStart: 1, questionEnd: 1 }],
      groups: [],
      questions: [
        {
          partCode: 'PART_2',
          number: 1,
          prompt: 'Where?',
          options: ['A', 'B', 'C'].map((key) => ({ key, text: key, correct: key === 'A' })),
        },
      ],
    })
    expect(exam.status).toBe(201)
    const created = await admin.post('/assignments').send({
      title: 'Nghe Part 2',
      examId: exam.body.id,
      partCodes: ['PART_2'],
      durationSeconds: 300,
      studentIds: [],
    })
    // empty studentIds means the whole class, including the student created above
    expect(created.status).toBe(201)

    const reading = await admin.post('/exams/import-authored').send(authored(`GV-RC-${Date.now()}`))
    const readingAsg = await admin.post('/assignments').send({
      title: 'Đọc',
      examId: reading.body.id,
      partCodes: ['PART_5'],
      durationSeconds: 300,
    })
    expect((await postRaw(readingAsg.body.id, 'audio/file', 'audio/mpeg', 'x.mp3', Buffer.from('ID3'))).status).toBe(400)

    expect((await postRaw(created.body.id, 'audio/file', 'application/pdf', 'x.pdf', Buffer.from('%PDF'))).status).toBe(400)
    expect((await postRaw(created.body.id, 'audio/file', 'audio/mpeg', 'clip.mp3', Buffer.from('ID3-fake'))).status).toBe(200)
    expect((await postRaw(created.body.id, 'images', 'image/jpeg', 'trang-1.jpg', Buffer.from('jpeg'))).status).toBe(200)
    expect((await admin.get('/assignments')).body.find((a: { id: string }) => a.id === created.body.id)).toMatchObject({ hasAudio: true, imageCount: 1 })

    const started = await student.post(`/assignments/${created.body.id}/start`).send({})
    expect(started.status).toBe(200)
    const player = await student.get(`/attempts/${started.body.id}`)
    expect(player.body.audio).toHaveLength(1)
    expect(player.body.audio[0].partCodes).toEqual(['PART_2'])
    expect(player.body.audio[0].url).toMatch(/^https:\/\/r2\.test\/assignments\//)
    expect(player.body.sheetImages).toHaveLength(1)
    expect(player.body.sheetImages[0].url).toMatch(/images\//)
    expect(JSON.stringify(player.body)).not.toMatch(/objectKey|"bucket"/)
  })

  it('assigns a fill-in exercise, scores typed answers, then saves it into the bank', async () => {
    const created = await admin.post('/assignments/fill').send({
      title: 'Điền từ tuần kiểm tra',
      durationSeconds: 600,
      dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      studentIds: [studentId],
      items: [
        { prompt: 'The train was ___ late.', answers: ['very | extremely'] },
        { prompt: 'Please ___ the form and ___ it today.', answers: ['complete', 'submit | send'] },
      ],
    })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({ fillBlank: true, inBank: false, wholeExam: false, partCodes: ['FILL_1'] })

    const hidden = await admin.get('/exams')
    expect((hidden.body as Array<{ id: string }>).some((exam) => exam.id === created.body.examId)).toBe(false)

    const started = await student.post(`/assignments/${created.body.id}/start`).send({})
    expect(started.status).toBe(200)
    const player = await student.get(`/attempts/${started.body.id}`)
    const questions = player.body.questions as Array<{ id: string; prompt: string; options: unknown[]; blankIndex: number; answerText: string | null }>
    expect(questions).toHaveLength(3)
    expect(questions[0]).toMatchObject({ prompt: 'The train was ___ late.', options: [], blankIndex: 0, answerText: null })
    expect(questions[1].blankIndex).toBe(0)
    expect(questions[2].blankIndex).toBe(1)
    expect(JSON.stringify(player.body)).not.toMatch(/extremely|complete|send/)

    const putAnswer = (questionId: string, answerText: string) =>
      student.agent.put(`/api/v1/attempts/${started.body.id}/answers/${questionId}`).set(CSRF_HEADER, CSRF_HEADER_VALUE).send({ answerText })
    expect((await putAnswer(questions[0].id, 'Very')).status).toBe(200)
    expect((await putAnswer(questions[1].id, 'finish')).status).toBe(200)
    expect((await putAnswer(questions[2].id, 'submit')).status).toBe(200)

    const result = await student.post(`/attempts/${started.body.id}/submit`).send({})
    expect(result.status).toBe(200)
    expect(result.body).toMatchObject({ correctCount: 2, incorrectCount: 1, unansweredCount: 0 })

    const review = await student.get(`/attempts/${started.body.id}/review`)
    expect(review.body.questions[0]).toMatchObject({ isCorrect: true, answerText: 'Very', correctText: 'very / extremely' })
    expect(review.body.questions[1]).toMatchObject({ isCorrect: false, correctText: 'complete' })

    const saved = await admin.post(`/assignments/${created.body.id}/bank`).send({})
    expect(saved.status).toBe(200)
    expect(saved.body.inBank).toBe(true)
    const bank = await admin.get('/exams')
    expect((bank.body as Array<{ id: string; status: string }>).find((exam) => exam.id === created.body.examId)).toMatchObject({ status: 'PUBLISHED' })
  })

  it('creates and completes a vocab game assignment with one-time rewards, guards, replay safety, and clears overdue in class report', async () => {
    const db = app.get(DB)
    const otherCreated = await admin.post('/users/students').send({ fullName: 'HV Không Giao Game' })
    const otherLogin = await login(app, otherCreated.body.user.studentCode as string, otherCreated.body.temporaryPassword as string)
    await otherLogin.c.post('/auth/change-password').send({ currentPassword: otherCreated.body.temporaryPassword, newPassword: 'StudentPass99' })
    const other = otherLogin.c
    const tag = `vg-${Date.now()}`
    const [vset] = await db
      .insert(vocabSets)
      .values({ topic: 'Game Test', topicKey: `game-test-${tag}`, title: `Deck ${tag}`, titleKey: `deck-${tag}` })
      .returning()
    const [u4] = await db.insert(vocabUnits).values({ setId: vset.id, position: 1 }).returning()
    const [u2] = await db.insert(vocabUnits).values({ setId: vset.id, position: 2 }).returning()

    await db.insert(vocabEntries).values([
      { setId: vset.id, unitId: u4.id, displayOrder: 0, word: `alpha${tag}`, wordKey: `alpha${tag}`, partOfSpeech: 'noun', meaning: 'nghĩa một', example: 'Test one. (Ví dụ một.)' },
      { setId: vset.id, unitId: u4.id, displayOrder: 1, word: `beta${tag}`, wordKey: `beta${tag}`, partOfSpeech: 'verb', meaning: 'nghĩa hai', example: 'Test two. (Ví dụ hai.)' },
      { setId: vset.id, unitId: u4.id, displayOrder: 2, word: `gamma${tag}`, wordKey: `gamma${tag}`, partOfSpeech: 'adj', meaning: 'nghĩa ba', example: '' },
      { setId: vset.id, unitId: u4.id, displayOrder: 3, word: `delta${tag}`, wordKey: `delta${tag}`, partOfSpeech: 'adv', meaning: 'nghĩa bốn', example: '' },
      { setId: vset.id, unitId: u2.id, displayOrder: 0, word: `eps${tag}`, wordKey: `eps${tag}`, partOfSpeech: 'noun', meaning: 'nghĩa năm', example: '' },
      { setId: vset.id, unitId: u2.id, displayOrder: 1, word: `zeta${tag}`, wordKey: `zeta${tag}`, partOfSpeech: 'noun', meaning: 'nghĩa sáu', example: '' },
    ])

    // Unit 2 (2 words) rejects MIX/MATCH/QUIZ (400) but allows SPELL (201)
    expect(
      (await admin.post('/assignments/vocab-game').send({ title: 'Fail mix', vocabSetId: vset.id, unitIndex: 2, gameKind: 'MIX', studentIds: [studentId] })).status,
    ).toBe(400)
    expect(
      (await admin.post('/assignments/vocab-game').send({ title: 'Ok spell', vocabSetId: vset.id, unitIndex: 2, gameKind: 'SPELL', studentIds: [studentId] })).status,
    ).toBe(201)

    // Create MIX assignment with points + pet food reward
    const futureDue = new Date(Date.now() + 86_400_000).toISOString()
    const created = await admin.post('/assignments/vocab-game').send({
      title: 'Bài tập Trộn 3 game',
      vocabSetId: vset.id,
      unitIndex: 1,
      gameKind: 'MIX',
      dueAt: futureDue,
      studentIds: [studentId],
      rewardPoints: 25,
      foodId: 'food-rare',
      foodQty: 2,
    })
    expect(created.status).toBe(201)
    expect(created.body.kind).toBe('VOCAB_GAME')
    expect(created.body.examId).toBeNull()
    expect(created.body.reward).toEqual({ rewardPoints: 25, foodId: 'food-rare', foodQty: 2 })
    const asgId = created.body.id as string

    // Cannot start via exam attempt endpoint
    expect((await student.post(`/assignments/${asgId}/start`).send({})).status).toBe(400)
    // Unassigned student cannot complete
    expect((await other.post(`/assignments/${asgId}/vocab-game/complete`).send({ score: 3, totalItems: 4 })).status).toBe(403)

    const beforePet = await student.get('/pets/me')
    const beforePts = Number(beforePet.body.rewardPoints ?? 0)
    const beforeFood = Number(beforePet.body.inventory['food-rare'] ?? 0)

    // Assigned student completes once -> receives rewards
    const first = await student.post(`/assignments/${asgId}/vocab-game/complete`).send({ score: 2, totalItems: 4 })
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ firstCompletion: true, rewardPointsAwarded: 25, rewardFoodId: 'food-rare', rewardFoodQty: 2 })

    const afterPet = await student.get('/pets/me')
    expect(Number(afterPet.body.rewardPoints)).toBe(beforePts + 25)
    expect(Number(afterPet.body.inventory['food-rare'])).toBe(beforeFood + 2)

    const [sub1] = await db
      .select()
      .from(assignmentVocabSubmissions)
      .where(and(eq(assignmentVocabSubmissions.assignmentId, asgId), eq(assignmentVocabSubmissions.userId, studentId)))
    expect(sub1).toBeTruthy()
    const origCompletedAt = sub1.completedAt.toISOString()

    // Replay updates best score without re-granting rewards or shifting completedAt
    const replay = await student.post(`/assignments/${asgId}/vocab-game/complete`).send({ score: 4, totalItems: 4 })
    expect(replay.status).toBe(200)
    expect(replay.body).toMatchObject({ firstCompletion: false, rewardPointsAwarded: 0, rewardFoodQty: 0 })

    const [sub2] = await db
      .select()
      .from(assignmentVocabSubmissions)
      .where(and(eq(assignmentVocabSubmissions.assignmentId, asgId), eq(assignmentVocabSubmissions.userId, studentId)))
    expect(sub2.score).toBe(4)
    expect(sub2.completedAt.toISOString()).toBe(origCompletedAt)

    const afterReplayPet = await student.get('/pets/me')
    expect(Number(afterReplayPet.body.rewardPoints)).toBe(beforePts + 25)
    expect(Number(afterReplayPet.body.inventory['food-rare'])).toBe(beforeFood + 2)

    // Student list reflects COMPLETED
    const listRes = await student.get('/assignments')
    const mine = (listRes.body as Array<{ id: string; myProgress?: { status: string; score?: number } }>).find((a) => a.id === asgId)
    expect(mine?.myProgress?.status).toBe('COMPLETED')
    expect(mine?.myProgress?.score).toBe(4)

    // Move dueAt into the past: completed student must NOT be marked overdue in class report
    await admin.agent
      .patch(`/api/v1/assignments/${asgId}`)
      .set(CSRF_HEADER, CSRF_HEADER_VALUE)
      .send({ dueAt: new Date(Date.now() - 60_000).toISOString() })
    const report = await admin.get('/reports/class')
    expect(report.status).toBe(200)
    const row = (report.body.inactive as Array<{ id: string; overdueCount: number }>).find((s) => s.id === studentId)
    const beforeOverdue = row?.overdueCount ?? 0

    // Uncompleted student cannot submit past dueAt -> 403
    const overdueAsg = await admin.post('/assignments/vocab-game').send({
      title: 'Bài game quá hạn',
      vocabSetId: vset.id,
      unitIndex: 1,
      gameKind: 'QUIZ',
      dueAt: new Date(Date.now() - 60_000).toISOString(),
      studentIds: [studentId],
    })
    expect(overdueAsg.status).toBe(201)
    expect((await student.post(`/assignments/${overdueAsg.body.id}/vocab-game/complete`).send({ score: 1, totalItems: 4 })).status).toBe(403)
    const reportAfter = await admin.get('/reports/class')
    const rowAfter = (reportAfter.body.inactive as Array<{ id: string; overdueCount: number }>).find((s) => s.id === studentId)
    // Only the newly created uncompleted overdueAsg adds 1 overdue count (not the completed asgId).
    expect(rowAfter?.overdueCount).toBe(beforeOverdue + 1)

    // Closed assignment rejects completion -> 403
    const closedAsg = await admin.post('/assignments/vocab-game').send({
      title: 'Bài game đã đóng',
      vocabSetId: vset.id,
      unitIndex: 1,
      gameKind: 'MATCH',
      studentIds: [studentId],
    })
    expect((await admin.post(`/assignments/${closedAsg.body.id}/close`).send({})).status).toBe(200)
    expect((await student.post(`/assignments/${closedAsg.body.id}/vocab-game/complete`).send({ score: 4, totalItems: 4 })).status).toBe(403)
  })
})
