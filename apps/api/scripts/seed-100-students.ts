/**
 * Seed ~100 sample students across 9 classes (8 open + 1 closed) with realistic
 * Vietnamese names, target scores, goals, daily goals, practice attempts,
 * reward points, and account statuses (active, pending first login, disabled).
 *
 * Dual-mode:
 *  - Live HTTP mode: when http://127.0.0.1:<PORT>/api/v1/health responds 200,
 *    seeds exclusively over HTTP (safe while dev server holds PGlite).
 *  - Offline DB mode: opens PGlite/Postgres directly via createDb() and closes cleanly.
 *
 * Run from apps/api:
 *   npm run seed:100
 */
import { hash } from '@node-rs/argon2'
import {
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  DEFAULT_NEW_ACCOUNT_PASSWORD,
  type ClassSummaryDto,
  type CredentialsIssuedDto,
  type ExamSummaryDto,
  type Paginated,
  type SessionDto,
  type TeacherPermissions,
  type UserDto,
} from '@toeic/shared'
import { and, asc, eq, sql } from 'drizzle-orm'
import { loadConfig, loadDotEnv } from '../src/config/app-config'
import { createDb } from '../src/db/database.module'
import {
  attemptAnswers,
  attempts,
  classMembers,
  classTeachers,
  classes,
  dailyGoals,
  examParts,
  exams,
  parts,
  questionOptions,
  questions,
  rewardPointLedger,
  users,
} from '../src/db/schema'

const STUDENT_PASSWORD = process.env.SEED_STUDENT_PASSWORD || 'Student12345'
const TEACHER_PASSWORD = process.env.SEED_TEACHER_PASSWORD || 'Teacher12345'
const ADMIN_NEW_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin12345'
const ARGON_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const

type ClassBlueprint = {
  slotName: string
  fallbackName?: string
  quota: number
  minScore: number
  maxScore: number
  closedAtEnd: boolean
  teachers: string[]
}

const CLASS_BLUEPRINTS: ReadonlyArray<ClassBlueprint> = [
  { slotName: 'Lớp K42', fallbackName: 'TOEIC 450+ Foundation K42', quota: 10, minScore: 450, maxScore: 550, closedAtEnd: false, teachers: ['gv.nam', 'gv.lan'] },
  { slotName: 'TOEIC 500+ Cơ Bản K19', quota: 12, minScore: 500, maxScore: 600, closedAtEnd: false, teachers: ['gv.nam'] },
  { slotName: 'TOEIC 550+ Tốc Chiến K20', quota: 12, minScore: 550, maxScore: 650, closedAtEnd: false, teachers: ['gv.huong', 'gv.lan'] },
  { slotName: 'TOEIC 600+ Bứt Phá K21', quota: 13, minScore: 600, maxScore: 700, closedAtEnd: false, teachers: ['gv.minh', 'gv.nam'] },
  { slotName: 'TOEIC 650+ K12', quota: 14, minScore: 650, maxScore: 780, closedAtEnd: false, teachers: ['gv.minh', 'gv.huong', 'gv.lan'] },
  { slotName: 'TOEIC 700+ Chuyên Sâu K14', quota: 12, minScore: 700, maxScore: 820, closedAtEnd: false, teachers: ['gv.minh', 'gv.huong'] },
  { slotName: 'TOEIC 750+ Luyện Đề K16', quota: 11, minScore: 750, maxScore: 860, closedAtEnd: false, teachers: ['gv.minh'] },
  { slotName: 'TOEIC 800+ K15', quota: 10, minScore: 800, maxScore: 950, closedAtEnd: false, teachers: ['gv.minh', 'gv.nam'] },
  { slotName: 'TOEIC 550+ K10', quota: 6, minScore: 550, maxScore: 650, closedAtEnd: true, teachers: ['gv.huong'] },
]

const TEACHER_SPECS: ReadonlyArray<{
  username: string
  fullName: string
  email: string
  permissions: TeacherPermissions
}> = [
  { username: 'gv.minh', fullName: 'Thầy Trần Minh', email: 'gv.minh@tmtoeic.local', permissions: { createStudents: true, manageAssignments: true, viewProgress: true } },
  { username: 'gv.huong', fullName: 'Cô Lê Thu Hương', email: 'gv.huong@tmtoeic.local', permissions: { createStudents: false, manageAssignments: true, viewProgress: true } },
  { username: 'gv.nam', fullName: 'Thầy Phạm Hải Nam', email: 'gv.nam@tmtoeic.local', permissions: { createStudents: true, manageAssignments: false, viewProgress: false } },
  { username: 'gv.lan', fullName: 'Cô Đặng Ngọc Lan', email: 'gv.lan@tmtoeic.local', permissions: { createStudents: true, manageAssignments: true, viewProgress: true } },
]

const SURNAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ',
  'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý',
] as const

const MIDDLE_AND_GIVEN = [
  'Minh Anh', 'Quốc Bảo', 'Thảo Nguyên', 'Gia Huy', 'Khánh Linh', 'Đức Mạnh', 'Hải Yến', 'Tuấn Kiệt',
  'Phương Thảo', 'Quang Vinh', 'Ngọc Mai', 'Hoàng Long', 'Thanh Trúc', 'Anh Tú', 'Bảo Châu', 'Thành Đạt',
  'Tường Vy', 'Nhật Minh', 'Thùy Dương', 'Trung Hiếu', 'Mỹ Duyên', 'Văn Khánh', 'Kim Ngân', 'Phúc Hưng',
  'Lan Anh', 'Hữu Phước', 'Diệu Linh', 'Gia Bảo', 'Mai Chi', 'Tuấn Dũng', 'Thu Hà', 'Xuân Trường',
  'Bích Ngọc', 'Quốc Thịnh', 'Yến Nhi', 'Minh Khôi', 'Cẩm Tú', 'Hoài Nam', 'Ánh Tuyết', 'Đình Khoa',
] as const

type StudentSeedItem = {
  index: number
  fullName: string
  email: string
  phone: string
}

function buildStudentCatalog(): StudentSeedItem[] {
  const items: StudentSeedItem[] = []
  for (let i = 0; i < 100; i++) {
    const surname = SURNAMES[i % SURNAMES.length]!
    const given = MIDDLE_AND_GIVEN[(i * 3 + Math.floor(i / SURNAMES.length)) % MIDDLE_AND_GIVEN.length]!
    const num = String(i + 1).padStart(3, '0')
    items.push({
      index: i,
      fullName: `${surname} ${given}`,
      email: `hv.s${num}@tmtoeic.local`,
      phone: `0913000${num}`,
    })
  }
  return items
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

class ApiSession {
  private cookies = new Map<string, string>()

  constructor(private readonly baseUrl: string) {}

  private cookieHeader(): string | undefined {
    if (this.cookies.size === 0) return undefined
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
  }

  private captureCookies(res: Response) {
    const anyHeaders = res.headers as unknown as { getSetCookie?: () => string[] }
    const setCookies = typeof anyHeaders.getSetCookie === 'function' ? anyHeaders.getSetCookie() : []
    for (const raw of setCookies) {
      const pair = raw.split(';', 1)[0]
      const eq = pair.indexOf('=')
      if (eq > 0) {
        const name = pair.slice(0, eq).trim()
        const value = pair.slice(eq + 1).trim()
        if (!value) this.cookies.delete(name)
        else this.cookies.set(name, value)
      }
    }
  }

  async request<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<{ status: number; data: T }> {
    for (let attempt = 0; attempt <= 15; attempt++) {
      const headers: Record<string, string> = {}
      const cookie = this.cookieHeader()
      if (cookie) headers.Cookie = cookie
      if (method !== 'GET') headers[CSRF_HEADER] = CSRF_HEADER_VALUE
      if (body !== undefined) headers['Content-Type'] = 'application/json'

      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
      this.captureCookies(res)
      if (res.status === 429 && attempt < 15) {
        await sleep(5000)
        continue
      }
      const text = await res.text()
      let data: unknown = null
      if (text) {
        try {
          data = JSON.parse(text)
        } catch {
          data = text
        }
      }
      return { status: res.status, data: data as T }
    }
    throw new Error(`${method} ${path} failed after 429 retries`)
  }

  async must<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const res = await this.request<T>(method, path, body)
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`${method} ${path} failed (${res.status}): ${JSON.stringify(res.data)}`)
    }
    return res.data
  }
}

async function probeLiveApi(port: number): Promise<string | null> {
  for (const host of ['127.0.0.1', 'localhost']) {
    const baseUrl = `http://${host}:${port}/api/v1`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    try {
      const res = await fetch(`${baseUrl}/health`, { signal: controller.signal })
      if (res.status === 200) return baseUrl
    } catch {
      // try next host
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

async function loginAdmin(baseUrl: string, username: string, bootstrapPassword?: string, recoveryCode?: string): Promise<ApiSession> {
  const candidates = [
    ...new Set(
      [process.env.SEED_ADMIN_PASSWORD, 'Admin12345', 'AdminPass123', 'ChangeMe123', bootstrapPassword, 'Test1234'].filter(
        (v): v is string => Boolean(v && v.trim()),
      ),
    ),
  ]
  for (const candidate of candidates) {
    const client = new ApiSession(baseUrl)
    const res = await client.request<SessionDto>('POST', '/auth/login', { identifier: username, password: candidate })
    if (res.status === 200) {
      if (res.data.user.mustChangePassword) {
        const nextPw = candidate === ADMIN_NEW_PASSWORD ? 'Admin123456' : ADMIN_NEW_PASSWORD
        await client.must('POST', '/auth/change-password', { currentPassword: candidate, newPassword: nextPw })
      }
      return client
    }
  }
  if (recoveryCode) {
    const client = new ApiSession(baseUrl)
    const res = await client.request<SessionDto>('POST', '/auth/recover-admin', {
      identifier: username,
      recoveryCode,
      newPassword: ADMIN_NEW_PASSWORD,
    })
    if (res.status === 200) return client
  }
  throw new Error(`Could not authenticate admin "${username}". Set SEED_ADMIN_PASSWORD=<current-password> and retry.`)
}

async function listAllUsers(admin: ApiSession, role: 'ADMIN' | 'TEACHER' | 'STUDENT'): Promise<UserDto[]> {
  const all: UserDto[] = []
  let page = 1
  while (true) {
    const res = await admin.must<Paginated<UserDto>>('GET', `/users?role=${role}&page=${page}&pageSize=100`)
    all.push(...res.items)
    if (all.length >= res.total || res.items.length === 0) break
    page++
  }
  return all
}

function targetScoreFor(bp: ClassBlueprint, idx: number): number {
  const span = Math.max(0, bp.maxScore - bp.minScore)
  const raw = bp.minScore + ((idx * 15) % (span + 5))
  return Math.min(990, Math.round(raw / 5) * 5)
}

function statusKindFor(slotIdx: number, seqInClass: number): 'ACTIVE' | 'PENDING' | 'DISABLED' {
  // ~8% disabled (1 student in classes 0..6, skip class 8 closed)
  if (seqInClass === 4 && slotIdx < 7) return 'DISABLED'
  // ~12% pending first login (1-2 students in open classes)
  if (seqInClass === 2 && slotIdx < 8) return 'PENDING'
  if (seqInClass === 8 && slotIdx < 5) return 'PENDING'
  return 'ACTIVE'
}

async function runPool<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>) {
  let cursor = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const current = items[cursor++]!
      await worker(current)
    }
  })
  await Promise.all(runners)
}

async function runLiveHttp(baseUrl: string) {
  const config = loadConfig()
  const admin = await loginAdmin(baseUrl, config.bootstrapAdminUsername, config.bootstrapAdminPassword, config.adminRecoveryCode)

  // 1. Ensure 4 sample teachers exist
  const existingTeachers = await listAllUsers(admin, 'TEACHER')
  const teacherIdByUsername = new Map<string, string>(existingTeachers.map((t) => [t.username, t.id]))
  for (const spec of TEACHER_SPECS) {
    if (!teacherIdByUsername.has(spec.username)) {
      const issued = await admin.must<CredentialsIssuedDto>('POST', '/users/staff', {
        username: spec.username,
        fullName: spec.fullName,
        email: spec.email,
        role: 'TEACHER',
        permissions: spec.permissions,
      })
      teacherIdByUsername.set(spec.username, issued.user.id)
      const tClient = new ApiSession(baseUrl)
      const loginRes = await tClient.request<SessionDto>('POST', '/auth/login', {
        identifier: spec.username,
        password: DEFAULT_NEW_ACCOUNT_PASSWORD,
      })
      if (loginRes.status === 200 && loginRes.data.user.mustChangePassword) {
        await tClient.must('POST', '/auth/change-password', {
          currentPassword: DEFAULT_NEW_ACCOUNT_PASSWORD,
          newPassword: TEACHER_PASSWORD,
        })
      }
    }
  }

  // 2. Ensure 9 classes exist (reusing existing ones)
  let rooms = await admin.must<ClassSummaryDto[]>('GET', '/classes')
  const resolvedRooms: Array<{ blueprint: ClassBlueprint; room: ClassSummaryDto }> = []

  for (const bp of CLASS_BLUEPRINTS) {
    let found = rooms.find((r) => r.name.toLowerCase() === bp.slotName.toLowerCase())
    if (!found && bp.fallbackName) {
      found = rooms.find((r) => r.name.toLowerCase() === bp.fallbackName!.toLowerCase())
    }
    if (!found) {
      const nameToCreate = bp.slotName === 'Lớp K42' && bp.fallbackName ? bp.fallbackName : bp.slotName
      found = await admin.must<ClassSummaryDto>('POST', '/classes', { name: nameToCreate })
    } else if (found.closedAt) {
      found = await admin.must<ClassSummaryDto>('POST', `/classes/${found.id}/close`, { closed: false })
    }

    const desiredTeacherIds = bp.teachers.map((u) => teacherIdByUsername.get(u)).filter((id): id is string => Boolean(id))
    const mergedTeacherIds = [...new Set([...found.teachers.map((t) => t.id), ...desiredTeacherIds])]
    if (mergedTeacherIds.length > 0) {
      found = await admin.must<ClassSummaryDto>('PUT', `/classes/${found.id}/teachers`, { teacherIds: mergedTeacherIds })
    }
    resolvedRooms.push({ blueprint: bp, room: found })
  }

  // 3. Inspect existing students & place any unassigned students first
  const existingStudents = await listAllUsers(admin, 'STUDENT')
  const existingEmails = new Set(existingStudents.map((s) => s.email?.toLowerCase()).filter((e): e is string => Boolean(e)))
  const countByClass = new Map<string, number>()
  for (const r of resolvedRooms) countByClass.set(r.room.id, 0)
  for (const s of existingStudents) {
    if (s.classId && countByClass.has(s.classId)) {
      countByClass.set(s.classId, (countByClass.get(s.classId) ?? 0) + 1)
    }
  }
  for (const s of existingStudents) {
    if (!s.classId) {
      const target = resolvedRooms.find((r) => !r.blueprint.closedAtEnd && (countByClass.get(r.room.id) ?? 0) < r.blueprint.quota) ?? resolvedRooms[0]!
      await admin.must('PUT', '/classes/members', { userId: s.id, classId: target.room.id })
      countByClass.set(target.room.id, (countByClass.get(target.room.id) ?? 0) + 1)
    }
  }

  // 4. Find published exam for practice attempts
  const examListRes = await admin.must<ExamSummaryDto[] | Paginated<ExamSummaryDto>>('GET', '/exams?status=PUBLISHED&pageSize=20')
  const examItems = Array.isArray(examListRes) ? examListRes : (examListRes.items ?? [])
  const demoExam = examItems.find((e) => e.code === 'DEMO-READING-01') ?? examItems[0] ?? null

  // 5. Top up each of the 9 classes to hit ~100 total students
  const catalog = buildStudentCatalog().filter((item) => !existingEmails.has(item.email.toLowerCase()))
  let catalogCursor = 0
  let remainingTotal = Math.max(0, 100 - existingStudents.length)

  type TaskSpec = {
    slotIdx: number
    seqInClass: number
    blueprint: ClassBlueprint
    room: ClassSummaryDto
    profile: StudentSeedItem
    kind: 'ACTIVE' | 'PENDING' | 'DISABLED'
  }
  const tasks: TaskSpec[] = []

  for (let slotIdx = 0; slotIdx < resolvedRooms.length; slotIdx++) {
    const { blueprint, room } = resolvedRooms[slotIdx]!
    const current = countByClass.get(room.id) ?? 0
    const need = Math.min(Math.max(0, blueprint.quota - current), remainingTotal)
    for (let seq = 0; seq < need; seq++) {
      const profile = catalog[catalogCursor++]
      if (!profile) break
      tasks.push({
        slotIdx,
        seqInClass: seq,
        blueprint,
        room,
        profile,
        kind: statusKindFor(slotIdx, seq),
      })
      remainingTotal--
    }
  }

  let createdCount = 0
  let activatedCount = 0
  let pendingCount = 0
  let disabledCount = 0
  let attemptsSubmitted = 0

  await runPool(tasks, 3, async (task) => {
    const targetScore = targetScoreFor(task.blueprint, task.profile.index)
    const issued = await admin.must<CredentialsIssuedDto>('POST', '/users/students', {
      fullName: task.profile.fullName,
      email: task.profile.email,
      phone: task.profile.phone,
      targetScore,
      classId: task.room.id,
    })
    createdCount++

    if (task.kind === 'DISABLED') {
      await admin.must('POST', `/users/${issued.user.id}/disable`)
      disabledCount++
      return
    }

    if (task.kind === 'PENDING') {
      pendingCount++
      return
    }

    const code = issued.user.studentCode ?? issued.user.username
    const stClient = new ApiSession(baseUrl)
    const loginRes = await stClient.request<SessionDto>('POST', '/auth/login', {
      identifier: code,
      password: DEFAULT_NEW_ACCOUNT_PASSWORD,
    })
    if (loginRes.status !== 200) {
      throw new Error(`Failed student login for ${code}: ${loginRes.status} ${JSON.stringify(loginRes.data)}`)
    }
    if (loginRes.data.user.mustChangePassword) {
      await stClient.must('POST', '/auth/change-password', {
        currentPassword: DEFAULT_NEW_ACCOUNT_PASSWORD,
        newPassword: STUDENT_PASSWORD,
      })
    }
    activatedCount++

    // Goal
    if (task.profile.index % 7 === 0) {
      const fourSkillScore = Math.min(1390, Math.round((targetScore + 280) / 5) * 5)
      await stClient.must('PATCH', '/me/goal', { goal: { track: 'FOUR_SKILL', score: fourSkillScore } })
    } else {
      await stClient.must('PATCH', '/me/goal', { goal: { track: 'TWO_SKILL', score: targetScore } })
    }

    // Half of activated students get daily goals, a submitted practice attempt, and reward points
    if (task.seqInClass % 2 === 0) {
      await stClient.must('PUT', '/me/daily-goals', {
        reading: 1 + (task.profile.index % 3),
        listening: 1 + (task.profile.index % 2),
        vocab: 10 + (task.profile.index % 4) * 5,
      })

      if (demoExam) {
        const attempt = await stClient.must<{ id: string }>('POST', `/exams/${demoExam.id}/attempts`, { mode: 'PRACTICE' })
        const detail = await stClient.must<{ questions: Array<{ id: string; options: Array<{ key: string }> }> }>(
          'GET',
          `/attempts/${attempt.id}`,
        )
        const totalQ = detail.questions.length
        const ratio = 0.45 + ((task.profile.index % 6) * 0.1) // 0.45 .. 0.95
        const answerCount = Math.max(1, Math.round(totalQ * ratio))
        for (let qIdx = 0; qIdx < answerCount; qIdx++) {
          const q = detail.questions[qIdx]!
          const optIdx = (task.profile.index + qIdx) % Math.max(1, q.options.length)
          const key = q.options[optIdx]?.key ?? 'A'
          await stClient.must('PUT', `/attempts/${attempt.id}/answers/${q.id}`, { selectedKey: key })
        }
        await stClient.must('POST', `/attempts/${attempt.id}/submit`)
        attemptsSubmitted++
      }

      const delta = 50 + ((task.profile.index * 75) % 1150)
      await admin.must('POST', '/reports/honor/points', {
        userId: issued.user.id,
        delta,
        reason: 'Điểm thưởng khởi tạo lớp mẫu',
      })
    }
  })

  // 6. Close closed classes at end
  for (const { blueprint, room } of resolvedRooms) {
    if (blueprint.closedAtEnd) {
      await admin.must('POST', `/classes/${room.id}/close`, { closed: true })
    }
  }

  rooms = await admin.must<ClassSummaryDto[]>('GET', '/classes')
  const finalStudents = await listAllUsers(admin, 'STUDENT')
  const activeFinal = finalStudents.filter((s) => s.status === 'ACTIVE' && !s.mustChangePassword).length
  const pendingFinal = finalStudents.filter((s) => s.status === 'ACTIVE' && s.mustChangePassword).length
  const disabledFinal = finalStudents.filter((s) => s.status === 'DISABLED').length

  console.log(
    JSON.stringify(
      {
        mode: 'live-http',
        createdThisRun: createdCount,
        createdBreakdown: { activated: activatedCount, pendingFirstLogin: pendingCount, disabled: disabledCount },
        attemptsSubmittedThisRun: attemptsSubmitted,
        totalClasses: rooms.length,
        totalStudents: finalStudents.length,
        statusBreakdown: { activeActivated: activeFinal, pendingFirstLogin: pendingFinal, disabled: disabledFinal },
        classes: rooms.map((r) => ({
          name: r.name,
          closed: Boolean(r.closedAt),
          memberCount: r.memberCount,
          activeMemberCount: r.activeMemberCount ?? r.memberCount,
          teachers: r.teachers.map((t) => t.fullName),
        })),
        sampleStudentPassword: STUDENT_PASSWORD,
        pendingStudentPassword: DEFAULT_NEW_ACCOUNT_PASSWORD,
      },
      null,
      2,
    ),
  )
}

async function runOfflineDb() {
  const config = loadConfig()
  const handle = await createDb(config)
  const { db } = handle

  try {
    const passwordActiveHash = await hash(STUDENT_PASSWORD, ARGON_OPTIONS)
    const passwordTempHash = await hash(DEFAULT_NEW_ACCOUNT_PASSWORD, ARGON_OPTIONS)
    const teacherHash = await hash(TEACHER_PASSWORD, ARGON_OPTIONS)
    const now = new Date()

    const [adminRow] = await db.select({ id: users.id }).from(users).where(eq(users.role, 'ADMIN')).limit(1)

    // Ensure 4 sample teachers
    const teacherIdByUsername = new Map<string, string>()
    const existingTeachers = await db.select({ id: users.id, username: users.username }).from(users).where(eq(users.role, 'TEACHER'))
    for (const t of existingTeachers) teacherIdByUsername.set(t.username, t.id)
    for (const spec of TEACHER_SPECS) {
      if (!teacherIdByUsername.has(spec.username)) {
        const [created] = await db
          .insert(users)
          .values({
            username: spec.username,
            passwordHash: teacherHash,
            fullName: spec.fullName,
            email: spec.email,
            role: 'TEACHER',
            status: 'ACTIVE',
            mustChangePassword: false,
            permCreateStudents: spec.permissions.createStudents,
            permManageAssignments: spec.permissions.manageAssignments,
            permViewProgress: spec.permissions.viewProgress,
            createdBy: adminRow?.id ?? null,
          })
          .returning({ id: users.id })
        teacherIdByUsername.set(spec.username, created!.id)
      }
    }

    // Ensure 9 classes
    const allRooms = await db.select().from(classes).orderBy(asc(classes.createdAt))
    const resolvedRooms: Array<{ blueprint: ClassBlueprint; id: string; name: string }> = []
    for (const bp of CLASS_BLUEPRINTS) {
      let found = allRooms.find((r) => r.name.toLowerCase() === bp.slotName.toLowerCase())
      if (!found && bp.fallbackName) {
        found = allRooms.find((r) => r.name.toLowerCase() === bp.fallbackName!.toLowerCase())
      }
      if (!found) {
        const nameToCreate = bp.slotName === 'Lớp K42' && bp.fallbackName ? bp.fallbackName : bp.slotName
        ;[found] = await db.insert(classes).values({ name: nameToCreate }).returning()
      } else if (found.closedAt) {
        ;[found] = await db.update(classes).set({ closedAt: null, updatedAt: now }).where(eq(classes.id, found.id)).returning()
      }
      for (const tu of bp.teachers) {
        const tid = teacherIdByUsername.get(tu)
        if (tid) {
          await db.insert(classTeachers).values({ classId: found!.id, userId: tid }).onConflictDoNothing()
        }
      }
      resolvedRooms.push({ blueprint: bp, id: found!.id, name: found!.name })
    }

    const existingStudents = await db
      .select({ id: users.id, email: users.email, classId: classMembers.classId })
      .from(users)
      .leftJoin(classMembers, eq(classMembers.userId, users.id))
      .where(eq(users.role, 'STUDENT'))

    const existingEmails = new Set(existingStudents.map((s) => s.email?.toLowerCase()).filter((e): e is string => Boolean(e)))
    const countByClass = new Map<string, number>()
    for (const r of resolvedRooms) countByClass.set(r.id, 0)
    for (const s of existingStudents) {
      if (s.classId && countByClass.has(s.classId)) {
        countByClass.set(s.classId, (countByClass.get(s.classId) ?? 0) + 1)
      }
    }

    const [exam] = await db.select().from(exams).where(eq(exams.status, 'PUBLISHED')).orderBy(asc(exams.createdAt)).limit(1)
    let examQuestions: Array<{ questionId: string; options: string[] }> = []
    let partCodes: string[] = []
    if (exam) {
      const epRows = await db
        .select({ examPartId: examParts.id, partCode: parts.code })
        .from(examParts)
        .innerJoin(parts, eq(parts.id, examParts.partId))
        .where(eq(examParts.examId, exam.id))
        .orderBy(asc(examParts.displayOrder))
      partCodes = epRows.map((e) => e.partCode)
      for (const ep of epRows) {
        const qs = await db.select({ id: questions.id }).from(questions).where(eq(questions.examPartId, ep.examPartId)).orderBy(asc(questions.questionNumber))
        for (const q of qs) {
          const opts = await db.select({ id: questionOptions.id }).from(questionOptions).where(eq(questionOptions.questionId, q.id))
          if (opts.length > 0) examQuestions.push({ questionId: q.id, options: opts.map((o) => o.id) })
        }
      }
    }

    const catalog = buildStudentCatalog().filter((item) => !existingEmails.has(item.email.toLowerCase()))
    let cursor = 0
    let remaining = Math.max(0, 100 - existingStudents.length)
    let createdCount = 0

    for (let slotIdx = 0; slotIdx < resolvedRooms.length; slotIdx++) {
      const room = resolvedRooms[slotIdx]!
      const need = Math.min(Math.max(0, room.blueprint.quota - (countByClass.get(room.id) ?? 0)), remaining)
      for (let seq = 0; seq < need; seq++) {
        const profile = catalog[cursor++]
        if (!profile) break
        const kind = statusKindFor(slotIdx, seq)
        const targetScore = targetScoreFor(room.blueprint, profile.index)
        const isFourSkill = kind === 'ACTIVE' && profile.index % 7 === 0
        const goalScore = isFourSkill ? Math.min(1390, Math.round((targetScore + 280) / 5) * 5) : targetScore
        const rewardPts = kind === 'ACTIVE' && seq % 2 === 0 ? 50 + ((profile.index * 75) % 1150) : 0

        await db.transaction(async (tx) => {
          const seqRes = (await tx.execute(sql`select nextval('student_code_seq') as n`)) as unknown as { rows: Array<{ n: string | number }> }
          const code = `${config.studentCodePrefix}-${seqRes.rows[0]!.n}`
          const [created] = await tx
            .insert(users)
            .values({
              username: code.toLowerCase(),
              studentCode: code,
              passwordHash: kind === 'ACTIVE' ? passwordActiveHash : passwordTempHash,
              fullName: profile.fullName,
              email: profile.email,
              phone: profile.phone,
              role: 'STUDENT',
              status: kind === 'DISABLED' ? 'DISABLED' : 'ACTIVE',
              mustChangePassword: kind === 'PENDING',
              goalTrack: kind === 'ACTIVE' ? (isFourSkill ? 'FOUR_SKILL' : 'TWO_SKILL') : null,
              targetScore: kind === 'ACTIVE' ? goalScore : targetScore,
              targetScoreMin: kind === 'ACTIVE' ? goalScore : targetScore,
              rewardPoints: rewardPts,
              lastLoginAt: kind === 'ACTIVE' ? now : null,
              createdBy: adminRow?.id ?? null,
            })
            .returning({ id: users.id })

          await tx.insert(classMembers).values({ classId: room.id, userId: created!.id })

          if (rewardPts > 0) {
            await tx.insert(rewardPointLedger).values({
              userId: created!.id,
              delta: rewardPts,
              reason: 'Điểm thưởng khởi tạo lớp mẫu',
              source: 'ADMIN',
              actorId: adminRow?.id ?? null,
            })
          }

          if (kind === 'ACTIVE' && seq % 2 === 0) {
            await tx.insert(dailyGoals).values({
              userId: created!.id,
              readingTarget: 1 + (profile.index % 3),
              listeningTarget: 1 + (profile.index % 2),
              vocabTarget: 10 + (profile.index % 4) * 5,
            })

            if (exam && examQuestions.length > 0) {
              const [attempt] = await tx
                .insert(attempts)
                .values({
                  userId: created!.id,
                  examId: exam.id,
                  mode: 'PRACTICE',
                  status: 'SUBMITTED',
                  partCodes,
                  scopeKey: 'ALL',
                  startedAt: new Date(now.getTime() - 600_000),
                  submittedAt: now,
                  durationSeconds: 600,
                  totalQuestions: examQuestions.length,
                  correctCount: Math.round(examQuestions.length * 0.7),
                  incorrectCount: examQuestions.length - Math.round(examQuestions.length * 0.7),
                  unansweredCount: 0,
                })
                .returning({ id: attempts.id })

              await tx.insert(attemptAnswers).values(
                examQuestions.map((q, qIdx) => ({
                  attemptId: attempt!.id,
                  questionId: q.questionId,
                  selectedOptionId: q.options[(profile.index + qIdx) % q.options.length]!,
                  isCorrect: qIdx % 3 !== 0,
                  answeredAt: now,
                  timeSpentSeconds: 25,
                })),
              )
            }
          }
        })

        createdCount++
        remaining--
      }
      if (room.blueprint.closedAtEnd) {
        await db.update(classes).set({ closedAt: now, updatedAt: now }).where(eq(classes.id, room.id))
      }
    }

    const totalClasses = (await db.select({ id: classes.id }).from(classes)).length
    const totalStudents = (await db.select({ id: users.id }).from(users).where(eq(users.role, 'STUDENT'))).length
    console.log(JSON.stringify({ mode: 'offline-db', createdThisRun: createdCount, totalClasses, totalStudents }, null, 2))
  } finally {
    await handle.close()
  }
}

async function main() {
  loadDotEnv()
  const config = loadConfig()
  const baseUrl = await probeLiveApi(config.port)
  if (baseUrl) {
    await runLiveHttp(baseUrl)
  } else {
    await runOfflineDb()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
