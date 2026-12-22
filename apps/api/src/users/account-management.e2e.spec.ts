import type { INestApplication } from '@nestjs/common'
import { CSRF_HEADER, CSRF_HEADER_VALUE, DEFAULT_NEW_ACCOUNT_PASSWORD, ERROR_CODES, VIEW_AS_HEADER } from '@toeic/shared'
import { ADMIN, createTestApp, login, type TestClient } from '../test/test-app'

const put = (c: TestClient, url: string, body: object) =>
  c.agent.put(`/api/v1${url}`).set(CSRF_HEADER, CSRF_HEADER_VALUE).send(body)

async function createAndActivateStaff(
  app: INestApplication,
  admin: TestClient,
  input: {
    username: string
    fullName: string
    role: 'ADMIN' | 'TEACHER'
    email?: string
    permissions?: { createStudents: boolean; manageAssignments: boolean; viewProgress: boolean }
  },
  newPassword: string,
) {
  const created = await admin.post('/users/staff').send(input)
  expect(created.status).toBe(201)
  const temp = created.body.temporaryPassword as string
  const logged = await login(app, input.username, temp)
  expect(logged.res.status).toBe(200)
  const ch = await logged.c.post('/auth/change-password').send({ currentPassword: temp, newPassword })
  expect(ch.status).toBe(200)
  return { id: created.body.user.id as string, user: ch.body.user, c: logged.c }
}

async function createAndActivateStudent(
  app: INestApplication,
  actor: TestClient,
  input: { fullName: string; email?: string; phone?: string; targetScore?: number; classId?: string },
  newPassword = 'StudentPass123',
) {
  const created = await actor.post('/users/students').send(input)
  expect(created.status).toBe(201)
  const code = created.body.user.studentCode as string
  const temp = created.body.temporaryPassword as string
  const logged = await login(app, code, temp)
  expect(logged.res.status).toBe(200)
  const ch = await logged.c.post('/auth/change-password').send({ currentPassword: temp, newPassword })
  expect(ch.status).toBe(200)
  return { id: created.body.user.id as string, code, user: ch.body.user, c: logged.c }
}

describe('Account Management: ADMIN, TEACHER, STUDENT (e2e on PGlite)', () => {
  let app: INestApplication
  let admin: TestClient
  let adminId: string
  let defaultClassId: string

  beforeAll(async () => {
    app = await createTestApp()
    const a = await login(app, ADMIN.username, ADMIN.password)
    expect(a.res.status).toBe(200)
    await a.c.post('/auth/change-password').send({ currentPassword: ADMIN.password, newPassword: 'AdminPass123' }).expect(200)
    admin = a.c
    adminId = a.res.body.user.id as string

    const rooms = await admin.get('/classes').expect(200)
    if (rooms.body.length > 0) {
      defaultClassId = rooms.body[0].id as string
    } else {
      const created = await admin.post('/classes').send({ name: 'Lớp Mặc Định' }).expect(201)
      defaultClassId = created.body.id as string
    }
  })

  afterAll(async () => {
    await app.close()
  })

  describe('ADMIN account & class management', () => {
    let secAdminId: string

    it('creates secondary ADMIN and TEACHER accounts and lists them by role without passwordHash', async () => {
      const sec = await createAndActivateStaff(
        app,
        admin,
        { username: 'admin.secondary', fullName: 'Admin Thứ Hai', role: 'ADMIN', email: 'admin.sec@example.com' },
        'AdminSec12345',
      )
      secAdminId = sec.id

      const t = await createAndActivateStaff(
        app,
        admin,
        {
          username: 'teacher.alpha',
          fullName: 'Thầy Alpha',
          role: 'TEACHER',
          permissions: { createStudents: true, manageAssignments: false, viewProgress: true },
        },
        'TeacherAlpha1',
      )

      const admins = await admin.get('/users?role=ADMIN&pageSize=100').expect(200)
      expect(admins.body.items.some((u: { id: string }) => u.id === secAdminId)).toBe(true)
      expect(JSON.stringify(admins.body)).not.toMatch(/password_?hash/i)

      const teachers = await admin.get('/users?role=TEACHER&pageSize=100').expect(200)
      const hit = teachers.body.items.find((u: { id: string }) => u.id === t.id)
      expect(hit).toBeDefined()
      expect(hit.permissions).toEqual({ createStudents: true, manageAssignments: false, viewProgress: true })
    })

    it('rejects PATCH /users/:id/permissions on ADMIN or STUDENT accounts', async () => {
      const student = await admin.post('/users/students').send({ fullName: 'HV Permission Check', classId: defaultClassId }).expect(201)
      await admin
        .patch(`/users/${secAdminId}/permissions`)
        .send({ permissions: { createStudents: true, manageAssignments: true, viewProgress: true } })
        .expect(404)
      await admin
        .patch(`/users/${student.body.user.id}/permissions`)
        .send({ permissions: { createStudents: true, manageAssignments: true, viewProgress: true } })
        .expect(404)
    })

    it('disables and re-enables a TEACHER, immediately blocking active session and login', async () => {
      const t = await createAndActivateStaff(
        app,
        admin,
        { username: 'teacher.toggle', fullName: 'Cô Toggle', role: 'TEACHER' },
        'TeacherToggle1',
      )
      await t.c.get('/auth/me').expect(200)

      const disabled = await admin.post(`/users/${t.id}/disable`).expect(200)
      expect(disabled.body.status).toBe('DISABLED')

      const activeCheck = await t.c.get('/auth/me')
      expect(activeCheck.status).toBe(401)
      expect(activeCheck.body.error.code).toBe(ERROR_CODES.SESSION_EXPIRED)

      const loginDisabled = await login(app, 'teacher.toggle', 'TeacherToggle1')
      expect(loginDisabled.res.status).toBe(403)
      expect(loginDisabled.res.body.error.code).toBe(ERROR_CODES.ACCOUNT_DISABLED)

      const enabled = await admin.post(`/users/${t.id}/enable`).expect(200)
      expect(enabled.body.status).toBe('ACTIVE')
      expect((await login(app, 'teacher.toggle', 'TeacherToggle1')).res.status).toBe(200)
    })

    it('resets a TEACHER password, revokes existing sessions, and issues one-time temp password', async () => {
      const t = await createAndActivateStaff(
        app,
        admin,
        { username: 'teacher.reset', fullName: 'Thầy Reset', role: 'TEACHER' },
        'TeacherReset1',
      )
      await t.c.get('/auth/me').expect(200)

      const reset = await admin.post(`/users/${t.id}/reset-password`).expect(200)
      const temp = reset.body.temporaryPassword as string
      expect(temp).toBeTruthy()
      expect(reset.body.user.mustChangePassword).toBe(true)

      await t.c.get('/auth/me').expect(401)
      expect((await login(app, 'teacher.reset', 'TeacherReset1')).res.status).toBe(401)

      const reLogin = await login(app, 'teacher.reset', temp)
      expect(reLogin.res.status).toBe(200)
      expect(reLogin.res.body.user.mustChangePassword).toBe(true)
    })

    it('enforces multi-admin boundaries: no self-disable, no staff in bulk status, no view-as on another admin', async () => {
      await admin.post(`/users/${adminId}/disable`).expect(400)
      await admin.post('/users/bulk/status').send({ userIds: [secAdminId], status: 'DISABLED' }).expect(400)
      await admin.post('/users/bulk/status').send({ userIds: [adminId], status: 'DISABLED' }).expect(400)

      // Admin CAN disable/enable another admin via single endpoint
      await admin.post(`/users/${secAdminId}/disable`).expect(200)
      expect((await login(app, 'admin.secondary', 'AdminSec12345')).res.status).toBe(403)
      await admin.post(`/users/${secAdminId}/enable`).expect(200)
      expect((await login(app, 'admin.secondary', 'AdminSec12345')).res.status).toBe(200)

      // Admin cannot view-as another admin
      await admin.post('/auth/view-as').send({ userId: secAdminId }).expect(403)
      await admin.get('/auth/me').set(VIEW_AS_HEADER, secAdminId).expect(403)
    })

    it('manages full class lifecycle: create, rename, duplicate 409, assign teachers/students, close/reopen, honor-reset, delete', async () => {
      const c1 = await admin.post('/classes').send({ name: 'Lớp Lifecycle A' }).expect(201)
      const c2 = await admin.post('/classes').send({ name: 'Lớp Lifecycle B' }).expect(201)
      await admin.post('/classes').send({ name: 'lớp lifecycle a' }).expect(409)

      const renamed = await admin.patch(`/classes/${c1.body.id}`).send({ name: 'Lớp Lifecycle A1' }).expect(200)
      expect(renamed.body.name).toBe('Lớp Lifecycle A1')
      await admin.patch(`/classes/${c2.body.id}`).send({ name: 'lớp lifecycle a1' }).expect(409)

      const teacher = await createAndActivateStaff(
        app,
        admin,
        { username: 'teacher.classmgr', fullName: 'Cô Quản Lớp', role: 'TEACHER' },
        'TeacherClass1',
      )
      const st = await createAndActivateStudent(app, admin, { fullName: 'HV Lifecycle', classId: c1.body.id })

      // Assigning non-teacher to class teachers fails; assigning non-student to class members fails
      await put(admin, `/classes/${c1.body.id}/teachers`, { teacherIds: [st.id] }).expect(400)
      await put(admin, `/classes/${c1.body.id}/teachers`, { teacherIds: [secAdminId] }).expect(400)
      const assignedT = await put(admin, `/classes/${c1.body.id}/teachers`, { teacherIds: [teacher.id] }).expect(200)
      expect(assignedT.body.teachers).toHaveLength(1)

      await put(admin, '/classes/members', { userId: teacher.id, classId: c1.body.id }).expect(404)
      await put(admin, '/classes/members', { userId: st.id, classId: c2.body.id }).expect(200)
      expect((await admin.get(`/users/${st.id}`)).body.classId).toBe(c2.body.id)

      // Close c2: blocks adding/moving students into c2, but existing student in c2 still logs in & views dashboard
      await admin.post(`/classes/${c2.body.id}/close`).send({ closed: true }).expect(201)
      await admin.post('/users/students').send({ fullName: 'HV Blocked Close', classId: c2.body.id }).expect(409)
      const stOther = await admin.post('/users/students').send({ fullName: 'HV Move Target', classId: c1.body.id }).expect(201)
      await put(admin, '/classes/members', { userId: stOther.body.user.id, classId: c2.body.id }).expect(409)
      await put(admin, '/classes/members/bulk', { userIds: [stOther.body.user.id], classId: c2.body.id }).expect(409)
      await st.c.get('/me/dashboard').expect(200)

      // Reopen c2: allows adding again
      await admin.post(`/classes/${c2.body.id}/close`).send({ closed: false }).expect(201)
      await admin.post('/users/students').send({ fullName: 'HV Reopened', classId: c2.body.id }).expect(201)

      // Honor reset
      const resetRes = await admin.post(`/classes/${c2.body.id}/honor-reset`)
      expect([200, 201]).toContain(resetRes.status)
      expect(resetRes.body.resetAt).toBeTruthy()

      // Delete class: student accounts remain ACTIVE with classId=null
      await admin.delete(`/classes/${c2.body.id}`).expect(200)
      const afterDelete = await admin.get(`/users/${st.id}`).expect(200)
      expect(afterDelete.body.status).toBe('ACTIVE')
      expect(afterDelete.body.classId).toBeNull()
      expect(afterDelete.body.className).toBeNull()
    })

    it('adjusts student reward points (add, deduct, clamp at 0)', async () => {
      const st = await admin.post('/users/students').send({ fullName: 'HV Điểm Thưởng', classId: defaultClassId }).expect(201)
      const stId = st.body.user.id as string

      const added = await admin.post('/reports/honor/points').send({ userId: stId, delta: 200, reason: 'Thưởng kiểm tra' }).expect(201)
      expect(added.body.rewardPoints).toBe(200)

      const deducted = await admin.post('/reports/honor/points').send({ userId: stId, delta: -500, reason: 'Trừ điểm test' }).expect(201)
      expect(deducted.body.rewardPoints).toBe(0)
    })
  })

  describe('TEACHER account management, class isolation & permission matrix', () => {
    let classA: string
    let classB: string
    let classC: string
    let fullTeacher: { id: string; c: TestClient }
    let unassignedTeacher: { id: string; c: TestClient }
    let studentA: { id: string; code: string }
    let studentB: { id: string; code: string }
    let studentC: { id: string; code: string }

    beforeAll(async () => {
      classA = (await admin.post('/classes').send({ name: 'Lớp GV A' }).expect(201)).body.id as string
      classB = (await admin.post('/classes').send({ name: 'Lớp GV B' }).expect(201)).body.id as string
      classC = (await admin.post('/classes').send({ name: 'Lớp GV C (Ngoài)' }).expect(201)).body.id as string

      fullTeacher = await createAndActivateStaff(
        app,
        admin,
        {
          username: 'teacher.full.iso',
          fullName: 'Thầy Đủ Quyền',
          role: 'TEACHER',
          permissions: { createStudents: true, manageAssignments: true, viewProgress: true },
        },
        'TeacherFull123',
      )
      unassignedTeacher = await createAndActivateStaff(
        app,
        admin,
        {
          username: 'teacher.unassigned',
          fullName: 'Cô Chưa Giao Lớp',
          role: 'TEACHER',
          permissions: { createStudents: true, manageAssignments: true, viewProgress: true },
        },
        'TeacherUnassigned1',
      )

      await put(admin, `/classes/${classA}/teachers`, { teacherIds: [fullTeacher.id] }).expect(200)
      await put(admin, `/classes/${classB}/teachers`, { teacherIds: [fullTeacher.id] }).expect(200)

      const sA = await admin.post('/users/students').send({ fullName: 'HV Lớp A', classId: classA }).expect(201)
      const sB = await admin.post('/users/students').send({ fullName: 'HV Lớp B', classId: classB }).expect(201)
      const sC = await admin.post('/users/students').send({ fullName: 'HV Lớp C', classId: classC }).expect(201)
      studentA = { id: sA.body.user.id, code: sA.body.user.studentCode }
      studentB = { id: sB.body.user.id, code: sB.body.user.studentCode }
      studentC = { id: sC.body.user.id, code: sC.body.user.studentCode }
    })

    it('unassigned teacher (0 classes) sees empty lists/stats and cannot create student without class', async () => {
      const rooms = await unassignedTeacher.c.get('/classes').expect(200)
      expect(rooms.body).toEqual([])

      const list = await unassignedTeacher.c.get('/users').expect(200)
      expect(list.body.items).toEqual([])
      expect(list.body.total).toBe(0)

      const stats = await unassignedTeacher.c.get('/users/stats/students').expect(200)
      expect(stats.body).toEqual({ total: 0, active: 0, disabled: 0, pendingFirstLogin: 0 })

      await unassignedTeacher.c.post('/users/students').send({ fullName: 'HV Không Lớp' }).expect(400)
    })

    it('multi-class teacher only sees/manages assigned classes & students and cannot call admin-only endpoints', async () => {
      const rooms = await fullTeacher.c.get('/classes').expect(200)
      const roomIds = (rooms.body as Array<{ id: string }>).map((r) => r.id)
      expect(roomIds).toContain(classA)
      expect(roomIds).toContain(classB)
      expect(roomIds).not.toContain(classC)

      // Managing 2 classes requires explicit classId when creating a student
      await fullTeacher.c.post('/users/students').send({ fullName: 'Thiếu classId' }).expect(400)
      await fullTeacher.c.post('/users/students').send({ fullName: 'Tạo Vào A', classId: classA }).expect(201)
      await fullTeacher.c.post('/users/students').send({ fullName: 'Tạo Vào C', classId: classC }).expect(403)

      // Bulk status works across managed classes A & B, rejected if C is included
      await fullTeacher.c.post('/users/bulk/status').send({ userIds: [studentA.id, studentB.id], status: 'DISABLED' }).expect(200)
      await fullTeacher.c.post('/users/bulk/status').send({ userIds: [studentA.id, studentB.id], status: 'ACTIVE' }).expect(200)
      await fullTeacher.c.post('/users/bulk/status').send({ userIds: [studentA.id, studentC.id], status: 'DISABLED' }).expect(403)

      // Cross-class isolation for unmanaged student C
      await fullTeacher.c.get(`/users/${studentC.id}`).expect(404)
      await fullTeacher.c.post(`/users/${studentC.id}/reset-password`).expect(404)
      await fullTeacher.c.post(`/users/${studentC.id}/disable`).expect(404)
      await fullTeacher.c.get(`/students/${studentC.id}/progress`).expect(404)
      await fullTeacher.c.get(`/students/${studentC.id}/attempts`).expect(404)
      await fullTeacher.c.get(`/users?classId=${classC}`).expect(403)

      // Reward points: teacher can only give positive points to managed students
      const okPts = await fullTeacher.c
        .post('/reports/honor/points')
        .send({ userId: studentA.id, delta: 50, reason: 'Thưởng phát biểu' })
        .expect(201)
      expect(okPts.body.rewardPoints).toBe(50)
      await fullTeacher.c.post('/reports/honor/points').send({ userId: studentA.id, delta: -10, reason: 'Không được trừ' }).expect(403)
      await fullTeacher.c.post('/reports/honor/points').send({ userId: studentC.id, delta: 50, reason: 'Ngoài lớp' }).expect(403)

      // Admin-only routes reject TEACHER with 403
      await fullTeacher.c.post('/classes').send({ name: 'GV Không Tạo Lớp' }).expect(403)
      await fullTeacher.c.patch(`/classes/${classA}`).send({ name: 'Đổi tên' }).expect(403)
      await fullTeacher.c.delete(`/classes/${classA}`).expect(403)
      await put(fullTeacher.c, `/classes/${classA}/teachers`, { teacherIds: [fullTeacher.id] }).expect(403)
      await put(fullTeacher.c, '/classes/members', { userId: studentA.id, classId: classB }).expect(403)
      await put(fullTeacher.c, '/classes/members/bulk', { userIds: [studentA.id], classId: classB }).expect(403)
      await fullTeacher.c.post('/users/staff').send({ username: 'gv.evil', fullName: 'Evil', role: 'TEACHER' }).expect(403)
      await fullTeacher.c
        .patch(`/users/${fullTeacher.id}/permissions`)
        .send({ permissions: { createStudents: true, manageAssignments: true, viewProgress: true } })
        .expect(403)
      await fullTeacher.c.post('/auth/view-as').send({ userId: studentA.id }).expect(403)
    })

    it('enforces granular teacher permission matrix across all 4 combinations', async () => {
      const tZero = await createAndActivateStaff(
        app,
        admin,
        {
          username: 'teacher.zero',
          fullName: 'GV Zero',
          role: 'TEACHER',
          permissions: { createStudents: false, manageAssignments: false, viewProgress: false },
        },
        'TeacherZero123',
      )
      const tCreateOnly = await createAndActivateStaff(
        app,
        admin,
        {
          username: 'teacher.createonly',
          fullName: 'GV CreateOnly',
          role: 'TEACHER',
          permissions: { createStudents: true, manageAssignments: false, viewProgress: false },
        },
        'TeacherCreate1',
      )
      const tViewOnly = await createAndActivateStaff(
        app,
        admin,
        {
          username: 'teacher.viewonly',
          fullName: 'GV ViewOnly',
          role: 'TEACHER',
          permissions: { createStudents: false, manageAssignments: false, viewProgress: true },
        },
        'TeacherView123',
      )
      const tAssignOnly = await createAndActivateStaff(
        app,
        admin,
        {
          username: 'teacher.assignonly',
          fullName: 'GV AssignOnly',
          role: 'TEACHER',
          permissions: { createStudents: false, manageAssignments: true, viewProgress: false },
        },
        'TeacherAssign1',
      )

      await put(admin, `/classes/${classA}/teachers`, {
        teacherIds: [fullTeacher.id, tZero.id, tCreateOnly.id, tViewOnly.id, tAssignOnly.id],
      }).expect(200)

      // 1. zero-grant
      await tZero.c.get('/users').expect(403)
      await tZero.c.get('/users/stats/students').expect(403)
      await tZero.c.get('/users/students/export').expect(403)
      await tZero.c.post('/users/students').send({ fullName: 'Denied', classId: classA }).expect(403)
      await tZero.c.get('/exams').expect(403)
      await tZero.c.get('/reports/class').expect(403)

      // 2. createStudents-only
      await tCreateOnly.c.get('/users').expect(200)
      await tCreateOnly.c.get('/users/students/template').expect(200)
      const createdByT = await tCreateOnly.c.post('/users/students').send({ fullName: 'Created By CreateOnly', classId: classA }).expect(201)
      const newStId = createdByT.body.user.id as string
      await tCreateOnly.c.post(`/users/${newStId}/disable`).expect(200)
      await tCreateOnly.c.post(`/users/${newStId}/enable`).expect(200)
      await tCreateOnly.c.post(`/users/${newStId}/reset-password`).expect(200)
      await tCreateOnly.c.get('/exams').expect(403)
      await tCreateOnly.c.get('/reports/class').expect(403)
      await tCreateOnly.c.get(`/students/${studentA.id}/progress`).expect(403)

      // 3. viewProgress-only
      await tViewOnly.c.get('/users').expect(200)
      await tViewOnly.c.get('/users/stats/students').expect(200)
      await tViewOnly.c.get(`/users/${studentA.id}`).expect(200)
      await tViewOnly.c.get('/users/students/export').expect(200)
      await tViewOnly.c.get(`/students/${studentA.id}/progress`).expect(200)
      await tViewOnly.c.get('/reports/class').expect(200)
      await tViewOnly.c.post('/users/students').send({ fullName: 'Denied', classId: classA }).expect(403)
      await tViewOnly.c.get('/users/students/template').expect(403)
      await tViewOnly.c.post('/users/students/import').expect(403)
      await tViewOnly.c.post(`/users/${studentA.id}/reset-password`).expect(403)
      await tViewOnly.c.post(`/users/${studentA.id}/disable`).expect(403)
      await tViewOnly.c.post('/users/bulk/status').send({ userIds: [studentA.id], status: 'DISABLED' }).expect(403)
      await tViewOnly.c.post('/exams').send({ code: 'NOPE', title: 'Nope', durationSeconds: 600, parts: [{ partCode: 'PART_5', questionStart: 101, questionEnd: 105 }] }).expect(403)

      // 4. manageAssignments-only
      await tAssignOnly.c.get('/users').expect(200)
      await tAssignOnly.c.get('/exams').expect(200)
      await tAssignOnly.c.get('/assignments').expect(200)
      await tAssignOnly.c.post('/users/students').send({ fullName: 'Denied', classId: classA }).expect(403)
      await tAssignOnly.c.post(`/users/${studentA.id}/disable`).expect(403)
      await tAssignOnly.c.get(`/students/${studentA.id}/progress`).expect(403)
      await tAssignOnly.c.get('/reports/class').expect(403)
    })

    it('lets teacher view unlocked staff frames and equip a staff frame', async () => {
      const rewards = await fullTeacher.c.get('/me/rewards').expect(200)
      expect(rewards.body.unlockedFrames.some((f: { frameId: string }) => f.frameId === 'staff-mentor')).toBe(true)

      const equipped = await put(fullTeacher.c, '/me/avatar-frame', { frameId: 'staff-mentor' }).expect(200)
      expect(equipped.body.avatarFrame).toBe('staff-mentor')
    })
  })

  describe('STUDENT self-management & RBAC boundaries', () => {
    it('blocks dashboard/profile on first login until password is changed', async () => {
      const created = await admin.post('/users/students').send({ fullName: 'HV First Login', classId: defaultClassId }).expect(201)
      const code = created.body.user.studentCode as string
      const temp = created.body.temporaryPassword as string
      expect(temp).toBe(DEFAULT_NEW_ACCOUNT_PASSWORD)

      const { c, res } = await login(app, code, temp)
      expect(res.status).toBe(200)
      expect(res.body.user.mustChangePassword).toBe(true)

      const dashBlocked = await c.get('/me/dashboard')
      expect(dashBlocked.status).toBe(403)
      expect(dashBlocked.body.error.code).toBe(ERROR_CODES.PASSWORD_CHANGE_REQUIRED)

      const profBlocked = await c.patch('/me/profile').send({ fullName: 'New Name', email: null, phone: null })
      expect(profBlocked.status).toBe(403)
      expect(profBlocked.body.error.code).toBe(ERROR_CODES.PASSWORD_CHANGE_REQUIRED)

      await c.post('/auth/change-password').send({ currentPassword: temp, newPassword: 'StudentFirst1' }).expect(200)
      await c.get('/me/dashboard').expect(200)
    })

    it('manages profile, goal, daily-goals, theme, frames, and active sessions, while enforcing strict RBAC', async () => {
      const other = await admin
        .post('/users/students')
        .send({ fullName: 'HV Email Khác', email: 'taken.student@example.com', classId: defaultClassId })
        .expect(201)
      const st = await createAndActivateStudent(app, admin, { fullName: 'HV Self Manage', classId: defaultClassId }, 'StudentSelf123')

      // Profile update & duplicate email 409
      const upd = await st.c
        .patch('/me/profile')
        .send({ fullName: 'HV Đã Đổi Tên', email: 'self.updated@example.com', phone: '0909888777' })
        .expect(200)
      expect(upd.body.user.fullName).toBe('HV Đã Đổi Tên')
      expect(upd.body.user.email).toBe('self.updated@example.com')
      expect((await st.c.get('/auth/me')).body.user.phone).toBe('0909888777')
      expect((await admin.get(`/users/${st.id}`)).body.fullName).toBe('HV Đã Đổi Tên')

      await st.c.patch('/me/profile').send({ fullName: 'HV Đã Đổi Tên', email: 'taken.student@example.com', phone: '0909888777' }).expect(409)

      // Goal: TWO_SKILL, FOUR_SKILL, out-of-range 400, clear null
      const g2 = await st.c.patch('/me/goal').send({ goal: { track: 'TWO_SKILL', score: 850 } }).expect(200)
      expect(g2.body.user.goal).toEqual({ track: 'TWO_SKILL', score: 850 })

      const g4 = await st.c.patch('/me/goal').send({ goal: { track: 'FOUR_SKILL', score: 1100 } }).expect(200)
      expect(g4.body.user.goal).toEqual({ track: 'FOUR_SKILL', score: 1100 })

      await st.c.patch('/me/goal').send({ goal: { track: 'TWO_SKILL', score: 1200 } }).expect(400)

      const gNull = await st.c.patch('/me/goal').send({ goal: null }).expect(200)
      expect(gNull.body.user.goal).toBeNull()

      // Daily goals
      await st.c.get('/me/daily-goals').expect(200)
      const savedDaily = await put(st.c, '/me/daily-goals', { reading: 2, listening: 1, vocab: 15 }).expect(200)
      expect(savedDaily.body.configured).toBe(true)
      expect(savedDaily.body.targets).toEqual({ reading: 2, listening: 1, vocab: 15 })

      // Theme preset & site-settings restriction
      await st.c.patch('/me/theme').send({ themePreset: 'spring' }).expect(200)
      const currentSite = (await admin.get('/site-settings').expect(200)).body
      await put(admin, '/site-settings', { ...currentSite, studentAllowedThemes: ['classic'] }).expect(200)
      await st.c.patch('/me/theme').send({ themePreset: 'spring' }).expect(403)
      await st.c.patch('/me/theme').send({ themePreset: null }).expect(200)

      // Avatar frame: free allowed, unearned leaderboard frame blocked
      const rewards = await st.c.get('/me/rewards').expect(200)
      expect(rewards.body.unlockedFrames.some((f: { frameId: string }) => f.frameId === 'none')).toBe(true)
      await put(st.c, '/me/avatar-frame', { frameId: 'none' }).expect(200)
      await put(st.c, '/me/avatar-frame', { frameId: 'center-top1' }).expect(403)

      // Session management across 2 devices
      const device2 = await login(app, st.code, 'StudentSelf123')
      expect(device2.res.status).toBe(200)
      const sessionsList = await st.c.get('/auth/sessions').expect(200)
      expect(sessionsList.body.length).toBeGreaterThanOrEqual(2)
      const otherSession = (sessionsList.body as Array<{ id: string; current: boolean }>).find((s) => !s.current)!
      await st.c.delete(`/auth/sessions/${otherSession.id}`).expect(204)
      await device2.c.get('/auth/me').expect(401)
      await st.c.get('/auth/me').expect(200)

      // Strict RBAC: Student rejected on all staff/admin endpoints
      await st.c.get('/users').expect(403)
      await st.c.post('/users/students').send({ fullName: 'Nope' }).expect(403)
      await st.c.get('/classes').expect(403)
      await st.c.post('/classes').send({ name: 'Nope' }).expect(403)
      await st.c.get('/reports/class').expect(403)
      await st.c.get(`/students/${other.body.user.id}/progress`).expect(403)
      await put(st.c, '/site-settings', { ...currentSite, brandName: 'Hacked' }).expect(403)
      await st.c.post('/auth/view-as').send({ userId: other.body.user.id }).expect(403)
    })
  })
})
