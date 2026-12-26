/**
 * Seed sample ADMIN, TEACHER, and STUDENT accounts with classes, permissions,
 * goals, practice attempts, and reward points over HTTP.
 *
 * Dual-mode:
 *  - If http://localhost:<PORT>/api/v1/health responds 200, seeds against the running API server.
 *  - Otherwise boots Nest AppModule in-process on 127.0.0.1:0, seeds over HTTP, and closes cleanly.
 *
 * Run from apps/api:
 *   npm run seed:accounts
 */
import type { INestApplication } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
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
import { AppModule } from '../src/app.module'
import { APP_CONFIG, loadConfig, loadDotEnv } from '../src/config/app-config'
import { configureApp } from '../src/setup'

const ADMIN_NEW_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin12345'
const TEACHER_PASSWORD = process.env.SEED_TEACHER_PASSWORD || 'Teacher12345'
const STUDENT_PASSWORD = process.env.SEED_STUDENT_PASSWORD || 'Student12345'

type HttpRes<T = unknown> = { status: number; data: T }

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

  async request<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<HttpRes<T>> {
    const headers: Record<string, string> = {}
    const cookie = this.cookieHeader()
    if (cookie) headers.Cookie = cookie
    if (method !== 'GET') {
      headers[CSRF_HEADER] = CSRF_HEADER_VALUE
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
    }
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    this.captureCookies(res)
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
    const timer = setTimeout(() => controller.abort(), 5000)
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

async function loginAdmin(
  baseUrl: string,
  username: string,
  bootstrapPassword?: string,
  recoveryCode?: string,
): Promise<{ client: ApiSession; password: string; recovered: boolean }> {
  const candidates = [
    ...new Set(
      [
        process.env.SEED_ADMIN_PASSWORD,
        'Admin12345',
        'AdminPass123',
        'ChangeMe123',
        bootstrapPassword,
        'Test1234',
      ].filter((v): v is string => Boolean(v && v.trim())),
    ),
  ]

  for (const candidate of candidates) {
    const client = new ApiSession(baseUrl)
    const res = await client.request<SessionDto>('POST', '/auth/login', { identifier: username, password: candidate })
    if (res.status === 200) {
      if (res.data.user.mustChangePassword) {
        const target = candidate === ADMIN_NEW_PASSWORD ? 'Admin123456' : ADMIN_NEW_PASSWORD
        await client.must<SessionDto>('POST', '/auth/change-password', { currentPassword: candidate, newPassword: target })
        return { client, password: target, recovered: false }
      }
      return { client, password: candidate, recovered: false }
    }
  }

  if (recoveryCode) {
    const client = new ApiSession(baseUrl)
    const res = await client.request<SessionDto>('POST', '/auth/recover-admin', {
      identifier: username,
      recoveryCode,
      newPassword: ADMIN_NEW_PASSWORD,
    })
    if (res.status === 200) {
      return { client, password: ADMIN_NEW_PASSWORD, recovered: true }
    }
  }

  throw new Error(
    `Could not authenticate admin "${username}". Set SEED_ADMIN_PASSWORD=<current-password> and retry.`,
  )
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

async function activateWithPassword(baseUrl: string, identifier: string, targetPassword: string): Promise<boolean> {
  const s = new ApiSession(baseUrl)
  const first = await s.request<SessionDto>('POST', '/auth/login', { identifier, password: DEFAULT_NEW_ACCOUNT_PASSWORD })
  if (first.status !== 200) return false
  if (first.data.user.mustChangePassword) {
    await s.must<SessionDto>('POST', '/auth/change-password', {
      currentPassword: DEFAULT_NEW_ACCOUNT_PASSWORD,
      newPassword: targetPassword,
    })
  }
  return true
}

async function main() {
  loadDotEnv()
  const config = loadConfig()

  let app: INestApplication | null = null
  let mode: 'live-http' | 'offline-app' = 'live-http'
  let baseUrl = await probeLiveApi(config.port)

  if (!baseUrl) {
    mode = 'offline-app'
    app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] })
    const cfg = app.get<ReturnType<typeof loadConfig>>(APP_CONFIG)
    cfg.seedDemoExam = true
    cfg.loginRateLimit = 100000
    configureApp(app)
    await app.listen(0, '127.0.0.1')
    const url = await app.getUrl()
    baseUrl = `${url.replace('[::1]', '127.0.0.1')}/api/v1`
  }

  try {
    const { client: admin, password: adminPassword, recovered } = await loginAdmin(
      baseUrl,
      config.bootstrapAdminUsername,
      config.bootstrapAdminPassword,
      config.adminRecoveryCode,
    )

    // 1. Seed Classes
    const classDefs = [
      { name: 'TOEIC 650+ K12', closedAtEnd: false },
      { name: 'TOEIC 800+ K15', closedAtEnd: false },
      { name: 'TOEIC 550+ K10', closedAtEnd: true },
    ] as const

    let rooms = await admin.must<ClassSummaryDto[]>('GET', '/classes')
    const classByName = new Map<string, ClassSummaryDto>()
    for (const def of classDefs) {
      let room = rooms.find((r) => r.name.toLowerCase() === def.name.toLowerCase())
      if (!room) {
        room = await admin.must<ClassSummaryDto>('POST', '/classes', { name: def.name })
      } else if (room.closedAt) {
        room = await admin.must<ClassSummaryDto>('POST', `/classes/${room.id}/close`, { closed: false })
      }
      classByName.set(def.name, room)
    }

    // 2. Seed Secondary Admin
    const existingAdmins = await listAllUsers(admin, 'ADMIN')
    let secondaryAdmin = existingAdmins.find((u) => u.username === 'admin.phu')
    if (!secondaryAdmin) {
      const issued = await admin.must<CredentialsIssuedDto>('POST', '/users/staff', {
        username: 'admin.phu',
        fullName: 'Nguyễn Quản Trị (Admin Phụ)',
        email: 'admin.phu@tmtoeic.local',
        role: 'ADMIN',
      })
      secondaryAdmin = issued.user
    }
    if (secondaryAdmin.status !== 'ACTIVE') {
      secondaryAdmin = await admin.must<UserDto>('POST', `/users/${secondaryAdmin.id}/enable`)
    }
    if (secondaryAdmin.mustChangePassword) {
      await activateWithPassword(baseUrl, secondaryAdmin.username, ADMIN_NEW_PASSWORD)
    }

    // 3. Seed 6 Teachers
    const teacherSpecs: Array<{
      username: string
      fullName: string
      email: string
      permissions: TeacherPermissions
      classes: string[]
      keepFirstLogin?: boolean
      disabled?: boolean
    }> = [
      {
        username: 'gv.minh',
        fullName: 'Thầy Trần Minh',
        email: 'gv.minh@tmtoeic.local',
        permissions: { createStudents: true, manageAssignments: true, viewProgress: true },
        classes: ['TOEIC 650+ K12', 'TOEIC 800+ K15'],
      },
      {
        username: 'gv.huong',
        fullName: 'Cô Lê Thu Hương',
        email: 'gv.huong@tmtoeic.local',
        permissions: { createStudents: false, manageAssignments: true, viewProgress: true },
        classes: ['TOEIC 650+ K12', 'TOEIC 550+ K10'],
      },
      {
        username: 'gv.nam',
        fullName: 'Thầy Phạm Hải Nam',
        email: 'gv.nam@tmtoeic.local',
        permissions: { createStudents: true, manageAssignments: false, viewProgress: false },
        classes: ['TOEIC 800+ K15'],
      },
      {
        username: 'gv.mai',
        fullName: 'Cô Vũ Thanh Mai',
        email: 'gv.mai@tmtoeic.local',
        permissions: { createStudents: true, manageAssignments: true, viewProgress: true },
        classes: [],
      },
      {
        username: 'gv.lan',
        fullName: 'Cô Đặng Ngọc Lan',
        email: 'gv.lan@tmtoeic.local',
        permissions: { createStudents: true, manageAssignments: true, viewProgress: true },
        classes: ['TOEIC 650+ K12'],
        keepFirstLogin: true,
      },
      {
        username: 'gv.khoi',
        fullName: 'Thầy Hoàng Khôi',
        email: 'gv.khoi@tmtoeic.local',
        permissions: { createStudents: false, manageAssignments: false, viewProgress: true },
        classes: [],
        disabled: true,
      },
    ]

    const existingTeachers = await listAllUsers(admin, 'TEACHER')
    const teacherByUsername = new Map<string, UserDto>()

    for (const spec of teacherSpecs) {
      let t = existingTeachers.find((u) => u.username === spec.username)
      if (!t) {
        const issued = await admin.must<CredentialsIssuedDto>('POST', '/users/staff', {
          username: spec.username,
          fullName: spec.fullName,
          email: spec.email,
          role: 'TEACHER',
          permissions: spec.permissions,
        })
        t = issued.user
      } else {
        t = await admin.must<UserDto>('PATCH', `/users/${t.id}/permissions`, { permissions: spec.permissions })
      }

      if (spec.disabled) {
        if (t.status !== 'DISABLED') {
          t = await admin.must<UserDto>('POST', `/users/${t.id}/disable`)
        }
      } else {
        if (t.status !== 'ACTIVE') {
          t = await admin.must<UserDto>('POST', `/users/${t.id}/enable`)
        }
        if (!spec.keepFirstLogin && t.mustChangePassword) {
          await activateWithPassword(baseUrl, t.username, TEACHER_PASSWORD)
        }
      }
      teacherByUsername.set(spec.username, t)
    }

    // 4. Assign Class Teachers (merge with any existing teachers on that class)
    rooms = await admin.must<ClassSummaryDto[]>('GET', '/classes')
    for (const def of classDefs) {
      const room = rooms.find((r) => r.name.toLowerCase() === def.name.toLowerCase())!
      const desiredIds = teacherSpecs
        .filter((spec) => spec.classes.includes(def.name))
        .map((spec) => teacherByUsername.get(spec.username)!.id)
      const mergedIds = [...new Set([...room.teachers.map((t) => t.id), ...desiredIds])]
      await admin.must<ClassSummaryDto>('PUT', `/classes/${room.id}/teachers`, { teacherIds: mergedIds })
    }

    // 5. Find a published exam for practice attempts
    const examListRes = await admin.must<ExamSummaryDto[] | Paginated<ExamSummaryDto>>('GET', '/exams?status=PUBLISHED&pageSize=20')
    const examItems = Array.isArray(examListRes) ? examListRes : (examListRes.items ?? [])
    const demoExam = examItems.find((e) => e.code === 'DEMO-READING-01') ?? examItems[0] ?? null

    // 6. Seed 7 Sample Students
    const studentSpecs: Array<{
      fullName: string
      email: string
      phone: string
      className: string
      targetScore: number
      goal?: { track: 'TWO_SKILL' | 'FOUR_SKILL'; score: number }
      dailyGoals?: { reading: number; listening: number; vocab: number }
      practiceRatio?: number
      rewardPoints?: number
      keepFirstLogin?: boolean
      disabled?: boolean
    }> = [
      {
        fullName: 'Nguyễn Minh Anh (Mẫu)',
        email: 'hv.minhanh@tmtoeic.local',
        phone: '0912000101',
        className: 'TOEIC 650+ K12',
        targetScore: 850,
        goal: { track: 'TWO_SKILL', score: 850 },
        dailyGoals: { reading: 2, listening: 1, vocab: 15 },
        practiceRatio: 0.85,
        rewardPoints: 500,
      },
      {
        fullName: 'Trần Quốc Bảo (Mẫu)',
        email: 'hv.quocbao@tmtoeic.local',
        phone: '0912000102',
        className: 'TOEIC 800+ K15',
        targetScore: 900,
        goal: { track: 'TWO_SKILL', score: 900 },
        dailyGoals: { reading: 3, listening: 2, vocab: 20 },
        practiceRatio: 0.95,
        rewardPoints: 850,
      },
      {
        fullName: 'Lê Thảo Nguyên (Mẫu)',
        email: 'hv.thaonguyen@tmtoeic.local',
        phone: '0912000103',
        className: 'TOEIC 650+ K12',
        targetScore: 750,
        goal: { track: 'FOUR_SKILL', score: 1050 },
        practiceRatio: 0.65,
        rewardPoints: 300,
      },
      {
        fullName: 'Phạm Gia Bảo (Chờ Đổi MK)',
        email: 'hv.moi.k12@tmtoeic.local',
        phone: '0912000104',
        className: 'TOEIC 650+ K12',
        targetScore: 700,
        keepFirstLogin: true,
      },
      {
        fullName: 'Hoàng Mai Chi (Chờ Đổi MK)',
        email: 'hv.moi.k15@tmtoeic.local',
        phone: '0912000105',
        className: 'TOEIC 800+ K15',
        targetScore: 800,
        keepFirstLogin: true,
      },
      {
        fullName: 'Đỗ Tuấn Dũng (Đã Khóa)',
        email: 'hv.bikhoa@tmtoeic.local',
        phone: '0912000106',
        className: 'TOEIC 650+ K12',
        targetScore: 650,
        disabled: true,
      },
      {
        fullName: 'Vũ Hải Yến (Lớp Đã Đóng)',
        email: 'hv.lopdong@tmtoeic.local',
        phone: '0912000107',
        className: 'TOEIC 550+ K10',
        targetScore: 600,
        practiceRatio: 0.7,
        rewardPoints: 150,
      },
    ]

    const existingStudents = await listAllUsers(admin, 'STUDENT')
    const seededStudents: Array<{
      studentCode: string
      fullName: string
      email: string
      className: string
      status: string
      mustChangePassword: boolean
      password: string
    }> = []

    for (const spec of studentSpecs) {
      const targetClass = classByName.get(spec.className)!
      let st = existingStudents.find((u) => u.email?.toLowerCase() === spec.email.toLowerCase())
      let createdNow = false

      if (!st) {
        const issued = await admin.must<CredentialsIssuedDto>('POST', '/users/students', {
          fullName: spec.fullName,
          email: spec.email,
          phone: spec.phone,
          targetScore: spec.targetScore,
          classId: targetClass.id,
        })
        st = issued.user
        createdNow = true
      } else if (st.classId !== targetClass.id) {
        await admin.must('PUT', '/classes/members', { userId: st.id, classId: targetClass.id })
      }

      if (spec.disabled) {
        if (st.status !== 'DISABLED') {
          st = await admin.must<UserDto>('POST', `/users/${st.id}/disable`)
        }
      } else {
        if (st.status !== 'ACTIVE') {
          st = await admin.must<UserDto>('POST', `/users/${st.id}/enable`)
        }
        if (!spec.keepFirstLogin && st.mustChangePassword) {
          const code = st.studentCode ?? st.username
          await activateWithPassword(baseUrl, code, STUDENT_PASSWORD)

          const studentClient = new ApiSession(baseUrl)
          const logged = await studentClient.request<SessionDto>('POST', '/auth/login', {
            identifier: code,
            password: STUDENT_PASSWORD,
          })
          if (logged.status === 200) {
            st = logged.data.user
            if (spec.goal) {
              await studentClient.must('PATCH', '/me/goal', { goal: spec.goal })
            }
            if (spec.dailyGoals) {
              await studentClient.must('PUT', '/me/daily-goals', spec.dailyGoals)
            }
            if (demoExam && spec.practiceRatio !== undefined) {
              const attempt = await studentClient.must<{ id: string }>('POST', `/exams/${demoExam.id}/attempts`, {
                mode: 'PRACTICE',
              })
              const detail = await studentClient.must<{
                questions: Array<{ id: string; options: Array<{ key: string }> }>
              }>('GET', `/attempts/${attempt.id}`)
              const totalQ = detail.questions.length
              const answerCount = Math.max(1, Math.round(totalQ * spec.practiceRatio))
              for (const q of detail.questions.slice(0, answerCount)) {
                const key = q.options[0]?.key ?? 'A'
                await studentClient.must('PUT', `/attempts/${attempt.id}/answers/${q.id}`, { selectedKey: key })
              }
              await studentClient.must('POST', `/attempts/${attempt.id}/submit`)
            }
          }
        }
      }

      if (createdNow && spec.rewardPoints && spec.rewardPoints > 0) {
        await admin.must('POST', '/reports/honor/points', {
          userId: st.id,
          delta: spec.rewardPoints,
          reason: 'Điểm thưởng khởi tạo dữ liệu mẫu',
        })
      }

      seededStudents.push({
        studentCode: st.studentCode ?? st.username,
        fullName: spec.fullName,
        email: spec.email,
        className: spec.className,
        status: spec.disabled ? 'DISABLED' : 'ACTIVE',
        mustChangePassword: spec.keepFirstLogin ? true : false,
        password: spec.keepFirstLogin ? DEFAULT_NEW_ACCOUNT_PASSWORD : STUDENT_PASSWORD,
      })
    }

    // 7. Close TOEIC 550+ K10 at the end
    const closedRoom = classByName.get('TOEIC 550+ K10')!
    await admin.must<ClassSummaryDto>('POST', `/classes/${closedRoom.id}/close`, { closed: true })

    const finalRooms = await admin.must<ClassSummaryDto[]>('GET', '/classes')
    const totalStudents = (await listAllUsers(admin, 'STUDENT')).length

    console.log(
      JSON.stringify(
        {
          mode,
          examUsed: demoExam?.code ?? null,
          classes: finalRooms.map((r) => ({
            name: r.name,
            closed: Boolean(r.closedAt),
            memberCount: r.memberCount,
            teachers: r.teachers.map((t) => t.fullName),
          })),
          admins: [
            { username: config.bootstrapAdminUsername, password: adminPassword, recovered },
            { username: 'admin.phu', password: ADMIN_NEW_PASSWORD, status: 'ACTIVE' },
          ],
          teachers: teacherSpecs.map((t) => ({
            username: t.username,
            fullName: t.fullName,
            permissions: t.permissions,
            classes: t.classes,
            status: t.disabled ? 'DISABLED' : 'ACTIVE',
            mustChangePassword: Boolean(t.keepFirstLogin),
            password: t.keepFirstLogin ? DEFAULT_NEW_ACCOUNT_PASSWORD : TEACHER_PASSWORD,
          })),
          seededStudents,
          totalStudentsInDb: totalStudents,
        },
        null,
        2,
      ),
    )
  } finally {
    if (app) {
      await app.close()
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
