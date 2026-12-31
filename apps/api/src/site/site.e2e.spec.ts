import type { INestApplication } from '@nestjs/common'
import { DEFAULT_SITE_SETTINGS } from '@toeic/shared'
import { ADMIN, client, createTestApp, login, type TestClient } from '../test/test-app'

describe('Site settings (e2e on PGlite)', () => {
  let app: INestApplication
  let admin: TestClient
  let teacher: TestClient
  const put = (c: TestClient, url: string, body: object) => c.agent.put(`/api/v1${url}`).set('x-toeic-client', 'web').send(body)

  beforeAll(async () => {
    app = await createTestApp()
    const a = await login(app, ADMIN.username, ADMIN.password)
    await a.c.post('/auth/change-password').send({ currentPassword: ADMIN.password, newPassword: 'AdminPass123' })
    admin = a.c

    const created = await admin.post('/users/staff').send({ username: 'teacher.site', fullName: 'Thầy Site', role: 'TEACHER' })
    const temp = created.body.temporaryPassword as string
    const t = await login(app, 'teacher.site', temp)
    await t.c.post('/auth/change-password').send({ currentPassword: temp, newPassword: 'TeacherPass99' })
    teacher = t.c
  })
  afterAll(async () => {
    await app.close()
  })

  it('is publicly readable with the seeded branding', async () => {
    const anon = client(app)
    const res = await anon.get('/site-settings')
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      brandName: DEFAULT_SITE_SETTINGS.brandName,
      slogan: DEFAULT_SITE_SETTINGS.slogan,
      phone: DEFAULT_SITE_SETTINGS.phone,
      theme: DEFAULT_SITE_SETTINGS.theme,
      backgroundMode: 'fixed',
      logoUrl: null,
    })
  })

  it('only the admin can change branding, theme, footer and contact; the change is persisted', async () => {
    expect((await put(teacher, '/site-settings', { slogan: 'Không được' })).status).toBe(403)

    const res = await put(admin, '/site-settings', {
      brandName: 'MINH TOEIC PRO',
      slogan: 'Lớp 900+',
      phone: '0909.123.456',
      address: '12 Nguyễn Huệ, Q.1',
      footerAbout: 'Cổng học mới.',
      theme: { primary: '#0f766e', primarySoft: '#99f6e4', paper: '#f0fdfa' },
      backgroundMode: 'sky',
      logoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      brandName: 'MINH TOEIC PRO',
      slogan: 'Lớp 900+',
      phone: '0909.123.456',
      address: '12 Nguyễn Huệ, Q.1',
      footerAbout: 'Cổng học mới.',
      theme: { primary: '#0f766e', primarySoft: '#99f6e4', paper: '#f0fdfa' },
      backgroundMode: 'sky',
    })
    expect(res.body.logoUrl).toMatch(/^data:image\/png;base64,/)
    expect(res.body.theme.button).toBe(DEFAULT_SITE_SETTINGS.theme.button)

    const colored = await put(admin, '/site-settings', {
      theme: { primary: '#0f766e', primarySoft: '#99f6e4', paper: '#f0fdfa', button: '#123456' },
    })
    expect(colored.status).toBe(200)
    expect(colored.body.theme.button).toBe('#123456')

    const again = await client(app).get('/site-settings')
    expect(again.body.slogan).toBe('Lớp 900+')
    expect(again.body.logoUrl).toBe(res.body.logoUrl)

    expect((await put(admin, '/site-settings', { theme: { primary: 'teal', primarySoft: '#99f6e4', paper: '#f0fdfa' } })).status).toBe(400)
    expect((await put(admin, '/site-settings', { theme: { primary: '#0f766e', primarySoft: '#99f6e4', paper: '#f0fdfa', button: 'blue' } })).status).toBe(400)
    expect((await put(admin, '/site-settings', { backgroundMode: 'sunset' })).status).toBe(400)
    expect((await put(admin, '/site-settings', { backgroundMode: 'gradient', themePreset: 'halloween' })).status).toBe(200)
    expect((await client(app).get('/site-settings')).body).toMatchObject({ backgroundMode: 'gradient', themePreset: 'halloween' })
    expect((await put(admin, '/site-settings', { backgroundMode: 'gradient', themePreset: 'teachers_day' })).status).toBe(400)
    expect((await put(admin, '/site-settings', { backgroundMode: 'gradient', themePreset: 'classic', studentAllowedThemes: ['classic', 'spring'] })).status).toBe(200)
    expect((await client(app).get('/site-settings')).body.studentAllowedThemes).toEqual(['classic', 'spring'])
    expect((await put(admin, '/site-settings', { studentAllowedThemes: [] })).status).toBe(200)
    expect((await client(app).get('/site-settings')).body.studentAllowedThemes).toEqual([])
    expect((await put(admin, '/site-settings', { backgroundMode: 'fixed', themePreset: 'classic', studentAllowedThemes: [...DEFAULT_SITE_SETTINGS.studentAllowedThemes] })).status).toBe(200)
  })

  it('supports admin custom background presets with validation, image serving, student selection, update, and delete fallback', async () => {
    const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const jpgTiny = png1x1.replace('data:image/png;', 'data:image/jpg;')
    const del = (c: TestClient, url: string) => c.agent.delete(`/api/v1${url}`).set('x-toeic-client', 'web')
    const patch = (c: TestClient, url: string, body: object) => c.agent.patch(`/api/v1${url}`).set('x-toeic-client', 'web').send(body)

    const studentCreated = await admin.post('/users/students').send({ fullName: 'HS Preset' })
    const temp = studentCreated.body.temporaryPassword as string
    const st = await login(app, studentCreated.body.user.studentCode as string, temp)
    await st.c.post('/auth/change-password').send({ currentPassword: temp, newPassword: 'StudentPass99' })

    // Non-admin rejected
    expect((await teacher.post('/site-settings/custom-presets').send({
      label: 'Cấm GV',
      imageDataUrl: png1x1,
      theme: { primary: '#0f766e', primarySoft: '#ccfbf1', paper: '#f0fdfa', button: '#0f766e' },
    })).status).toBe(403)

    // Invalid SVG / bogus base64 rejected
    expect((await admin.post('/site-settings/custom-presets').send({
      label: 'SVG Bad',
      imageDataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
      theme: { primary: '#0f766e', primarySoft: '#ccfbf1', paper: '#f0fdfa', button: '#0f766e' },
    })).status).toBe(400)
    expect((await admin.post('/site-settings/custom-presets').send({
      label: 'Bogus Bytes',
      imageDataUrl: 'data:image/png;base64,not-real-image-bytes',
      theme: { primary: '#0f766e', primarySoft: '#ccfbf1', paper: '#f0fdfa', button: '#0f766e' },
    })).status).toBe(400)

    // Create with image/png (allowed for students & applied as site default)
    const createdRes = await admin.post('/site-settings/custom-presets').send({
      label: 'Rừng Sương Sớm',
      imageDataUrl: png1x1,
      theme: { primary: '#0f766e', primarySoft: '#ccfbf1', paper: '#f0fdfa' },
      scrimOpacity: 0.57,
      preferredMode: 'light',
      allowForStudents: true,
      applyAsSiteTheme: true,
    })
    expect(createdRes.status).toBe(201)
    const presetId = createdRes.body.preset.id as string
    const initialImageUrl = createdRes.body.preset.imageUrl as string
    expect(presetId).toMatch(/^custom:/)
    expect(createdRes.body.preset.scrimOpacity).toBe(0.57)
    expect(createdRes.body.preset.theme.button).toBe('#0f766e')
    expect(createdRes.body.site.themePreset).toBe(presetId)
    expect(createdRes.body.site.studentAllowedThemes).toContain(presetId)

    // /site-settings lists metadata without raw imageData
    const settingsRes = await client(app).get('/site-settings')
    expect(settingsRes.status).toBe(200)
    expect(settingsRes.body.customThemePresets).toHaveLength(1)
    expect(settingsRes.body.customThemePresets[0].imageData).toBeUndefined()

    // Image endpoint serves valid WebP bytes
    const imgRes = await client(app).agent.get(initialImageUrl)
    expect(imgRes.status).toBe(200)
    expect(imgRes.headers['content-type']).toMatch(/image\/webp/)
    expect(imgRes.headers['x-content-type-options']).toBe('nosniff')

    // Student can select the allowed custom preset
    expect((await patch(st.c, '/me/theme', { themePreset: presetId })).status).toBe(200)
    expect((await st.c.get('/auth/me')).body.user.themePreset).toBe(presetId)

    // Update label/colors/scrim without replacing image keeps imageUrl version
    const metaUpdated = await patch(admin, `/site-settings/custom-presets/${presetId}`, {
      label: 'Rừng Sáng Sớm',
      scrimOpacity: 0.68,
      theme: { primary: '#166534', primarySoft: '#dcfce7', paper: '#f0fdf4', button: '#15803d' },
    })
    expect(metaUpdated.status).toBe(200)
    expect(metaUpdated.body.preset.label).toBe('Rừng Sáng Sớm')
    expect(metaUpdated.body.preset.imageUrl).toBe(initialImageUrl)
    expect(metaUpdated.body.site.theme.primary).toBe('#166534')

    // Replacing image with image/jpg rotates imageUrl version
    const imgUpdated = await patch(admin, `/site-settings/custom-presets/${presetId}`, {
      imageDataUrl: jpgTiny,
    })
    expect(imgUpdated.status).toBe(200)
    expect(imgUpdated.body.preset.imageUrl).not.toBe(initialImageUrl)

    // Malformed IDs
    expect((await patch(admin, '/site-settings/custom-presets/bad', { label: 'XX' })).status).toBe(400)
    expect((await del(admin, '/site-settings/custom-presets/bad')).status).toBe(400)
    expect((await client(app).get('/site-settings/custom-presets/bad/image')).status).toBe(404)

    // Delete resets site default to classic, student preset to null, and image returns 404
    const delRes = await del(admin, `/site-settings/custom-presets/${presetId}`)
    expect(delRes.status).toBe(200)
    expect(delRes.body.site.themePreset).toBe('classic')
    expect(delRes.body.site.studentAllowedThemes).not.toContain(presetId)
    expect((await st.c.get('/auth/me')).body.user.themePreset).toBeNull()
    expect((await client(app).get(`/site-settings/custom-presets/${presetId}/image`)).status).toBe(404)
  })
})
