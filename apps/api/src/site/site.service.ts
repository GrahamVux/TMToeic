import { Inject, Injectable } from '@nestjs/common'
import {
  DEFAULT_SITE_SETTINGS,
  DEFAULT_SITE_THEME,
  MAX_CUSTOM_THEME_PRESETS,
  THEME_PRESET_IDS,
  isCustomThemePresetId,
  type BackgroundMode,
  type CreateCustomThemePresetInput,
  type CustomThemePresetDto,
  type CustomThemePresetId,
  type SiteSettingsDto,
  type ThemePresetId,
  type UpdateCustomThemePresetInput,
  type UpdateSiteSettingsInput,
} from '@toeic/shared'
import { randomUUID } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import sharp from 'sharp'
import { AuditService } from '../audit/audit.service'
import { AppException } from '../common/app-exception'
import type { AuthUser } from '../common/decorators'
import { DB, type Db } from '../db/database.module'
import { siteSettings, siteThemePresets, users, type SiteSettingsRow } from '../db/schema'

const ID = 'default'
const PRESET_SET = new Set<string>(THEME_PRESET_IDS)
const IMAGE_DATA_URL_RE = /^data:image\/(webp|jpe?g|jpg|png);base64,([A-Za-z0-9+/=]+)$/i

@Injectable()
export class SiteService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<SiteSettingsDto> {
    const [row, customPresets] = await Promise.all([this.requireRow(), this.listCustomPresets()])
    return this.toDto(row, customPresets)
  }

  async update(actor: Pick<AuthUser, 'id'>, input: UpdateSiteSettingsInput, ip?: string): Promise<SiteSettingsDto> {
    await this.requireRow()
    const customPresets = await this.listCustomPresets()
    const validCustomIds = new Set<string>(customPresets.map((p) => p.id))

    if (input.themePreset !== undefined && isCustomThemePresetId(input.themePreset) && !validCustomIds.has(input.themePreset)) {
      throw AppException.badRequest('Preset giao diện tùy chỉnh không tồn tại.')
    }
    if (input.studentAllowedThemes !== undefined) {
      for (const id of input.studentAllowedThemes) {
        if (isCustomThemePresetId(id) && !validCustomIds.has(id)) {
          throw AppException.badRequest('Danh sách theme học viên chứa preset không tồn tại.')
        }
      }
    }

    const patch: Partial<SiteSettingsRow> = { updatedAt: new Date() }
    if (input.brandName !== undefined) patch.brandName = input.brandName
    if (input.slogan !== undefined) patch.slogan = input.slogan
    if (input.loginHeadline !== undefined) patch.loginHeadline = input.loginHeadline
    if (input.loginIntro !== undefined) patch.loginIntro = input.loginIntro
    if (input.footerAbout !== undefined) patch.footerAbout = input.footerAbout
    if (input.supportHeading !== undefined) patch.supportHeading = input.supportHeading
    if (input.supportDetail !== undefined) patch.supportDetail = input.supportDetail
    if (input.phone !== undefined) patch.phone = input.phone
    if (input.address !== undefined) patch.address = input.address
    if (input.hours !== undefined) patch.hours = input.hours
    if (input.channelHeading !== undefined) patch.channelHeading = input.channelHeading
    if (input.channelDetail !== undefined) patch.channelDetail = input.channelDetail
    if (input.legalNote !== undefined) patch.legalNote = input.legalNote
    if (input.copyright !== undefined) patch.copyright = input.copyright
    if (input.theme) {
      patch.themePrimary = input.theme.primary
      patch.themePrimarySoft = input.theme.primarySoft
      patch.themePaper = input.theme.paper
      if (input.theme.button) patch.themeButton = input.theme.button
    }
    if (input.backgroundMode !== undefined) patch.backgroundMode = input.backgroundMode
    if (input.themePreset !== undefined) patch.themePreset = input.themePreset
    if (input.studentAllowedThemes !== undefined) patch.studentAllowedThemes = [...new Set(input.studentAllowedThemes)]
    if (input.logoUrl !== undefined) patch.logoDataUrl = input.logoUrl
    if (input.faviconUrl !== undefined) patch.faviconDataUrl = input.faviconUrl
    if (input.honorBoardEnabled !== undefined) patch.honorBoardEnabled = input.honorBoardEnabled

    const [row] = await this.db.update(siteSettings).set(patch).where(eq(siteSettings.id, ID)).returning()
    await this.audit.log({ action: 'SITE_SETTINGS_UPDATED', actorId: actor.id, entityType: 'site_settings', entityId: ID, ip })
    return this.toDto(row, customPresets)
  }

  async createCustomPreset(
    actor: Pick<AuthUser, 'id'>,
    input: CreateCustomThemePresetInput,
    ip?: string,
  ): Promise<{ preset: CustomThemePresetDto; site: SiteSettingsDto }> {
    const normalized = await this.normalizeCustomPresetImage(input.imageDataUrl)
    const id = `custom:${randomUUID()}` as CustomThemePresetId
    const imageVersion = randomUUID()
    const now = new Date()

    const result = await this.db.transaction(async (tx) => {
      const existing = await this.listCustomPresets(tx)
      if (existing.length >= MAX_CUSTOM_THEME_PRESETS) {
        throw AppException.badRequest(`Chỉ lưu tối đa ${MAX_CUSTOM_THEME_PRESETS} preset tùy chỉnh. Hãy xóa bớt trước khi thêm mới.`)
      }
      const siteRow = await this.requireRow(tx)
      const buttonHex = input.theme.button ?? input.theme.primary

      await tx.insert(siteThemePresets).values({
        id,
        label: input.label,
        imageData: normalized.buffer,
        imageMime: normalized.mimeType,
        imageVersion,
        themePrimary: input.theme.primary,
        themePrimarySoft: input.theme.primarySoft,
        themePaper: input.theme.paper,
        themeButton: buttonHex,
        scrimPct: Math.round(input.scrimOpacity * 100),
        preferredMode: input.preferredMode,
        createdAt: now,
        updatedAt: now,
      })

      let updatedSite = siteRow
      if (input.allowForStudents || input.applyAsSiteTheme) {
        const patch: Partial<SiteSettingsRow> = { updatedAt: now }
        if (input.allowForStudents) {
          const curAllowed = Array.isArray(siteRow.studentAllowedThemes) ? siteRow.studentAllowedThemes : [...THEME_PRESET_IDS]
          patch.studentAllowedThemes = [...new Set([...curAllowed, id])]
        }
        if (input.applyAsSiteTheme) {
          patch.backgroundMode = 'gradient'
          patch.themePreset = id
          patch.themePrimary = input.theme.primary
          patch.themePrimarySoft = input.theme.primarySoft
          patch.themePaper = input.theme.paper
          patch.themeButton = buttonHex
        }
        const [saved] = await tx.update(siteSettings).set(patch).where(eq(siteSettings.id, ID)).returning()
        updatedSite = saved
      }

      const customPresets = await this.listCustomPresets(tx)
      return {
        preset: customPresets.find((p) => p.id === id)!,
        site: this.toDto(updatedSite, customPresets),
      }
    })

    await this.audit.log({
      action: 'SITE_CUSTOM_PRESET_CREATED',
      actorId: actor.id,
      entityType: 'site_theme_presets',
      entityId: id,
      ip,
    })
    return result
  }

  async updateCustomPreset(
    actor: Pick<AuthUser, 'id'>,
    id: string,
    input: UpdateCustomThemePresetInput,
    ip?: string,
  ): Promise<{ preset: CustomThemePresetDto; site: SiteSettingsDto }> {
    if (!isCustomThemePresetId(id)) {
      throw AppException.badRequest('ID preset không hợp lệ.')
    }
    const normalized = input.imageDataUrl !== undefined ? await this.normalizeCustomPresetImage(input.imageDataUrl) : null

    const result = await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: siteThemePresets.id,
          themePrimary: siteThemePresets.themePrimary,
          themePrimarySoft: siteThemePresets.themePrimarySoft,
          themePaper: siteThemePresets.themePaper,
          themeButton: siteThemePresets.themeButton,
        })
        .from(siteThemePresets)
        .where(eq(siteThemePresets.id, id))
        .limit(1)
      if (!existing) throw AppException.notFound('Không tìm thấy preset giao diện này.')

      const now = new Date()
      const patch: Partial<typeof siteThemePresets.$inferInsert> = { updatedAt: now }
      if (input.label !== undefined) patch.label = input.label
      if (input.scrimOpacity !== undefined) patch.scrimPct = Math.round(input.scrimOpacity * 100)
      if (input.preferredMode !== undefined) patch.preferredMode = input.preferredMode
      if (input.theme) {
        patch.themePrimary = input.theme.primary
        patch.themePrimarySoft = input.theme.primarySoft
        patch.themePaper = input.theme.paper
        patch.themeButton = input.theme.button ?? existing.themeButton
      }
      if (normalized) {
        patch.imageData = normalized.buffer
        patch.imageMime = normalized.mimeType
        patch.imageVersion = randomUUID()
      }

      await tx.update(siteThemePresets).set(patch).where(eq(siteThemePresets.id, id))

      let siteRow = await this.requireRow(tx)
      if (siteRow.themePreset === id && input.theme) {
        const [saved] = await tx
          .update(siteSettings)
          .set({
            themePrimary: input.theme.primary,
            themePrimarySoft: input.theme.primarySoft,
            themePaper: input.theme.paper,
            themeButton: input.theme.button ?? existing.themeButton,
            updatedAt: now,
          })
          .where(eq(siteSettings.id, ID))
          .returning()
        siteRow = saved
      }

      const customPresets = await this.listCustomPresets(tx)
      return {
        preset: customPresets.find((p) => p.id === id)!,
        site: this.toDto(siteRow, customPresets),
      }
    })

    await this.audit.log({
      action: 'SITE_CUSTOM_PRESET_UPDATED',
      actorId: actor.id,
      entityType: 'site_theme_presets',
      entityId: id,
      ip,
    })
    return result
  }

  async deleteCustomPreset(
    actor: Pick<AuthUser, 'id'>,
    id: string,
    ip?: string,
  ): Promise<{ site: SiteSettingsDto }> {
    if (!isCustomThemePresetId(id)) {
      throw AppException.badRequest('ID preset không hợp lệ.')
    }

    const result = await this.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(siteThemePresets)
        .where(eq(siteThemePresets.id, id))
        .returning({ id: siteThemePresets.id })
      if (!deleted) throw AppException.notFound('Không tìm thấy preset giao diện này.')

      const siteRow = await this.requireRow(tx)
      const curAllowed = Array.isArray(siteRow.studentAllowedThemes) ? siteRow.studentAllowedThemes : [...THEME_PRESET_IDS]
      const patch: Partial<SiteSettingsRow> = {
        studentAllowedThemes: curAllowed.filter((item) => item !== id),
        updatedAt: new Date(),
      }
      if (siteRow.themePreset === id) {
        patch.themePreset = 'classic'
        patch.themePrimary = DEFAULT_SITE_THEME.primary
        patch.themePrimarySoft = DEFAULT_SITE_THEME.primarySoft
        patch.themePaper = DEFAULT_SITE_THEME.paper
        patch.themeButton = DEFAULT_SITE_THEME.button ?? '#143899'
      }
      const [updatedSite] = await tx.update(siteSettings).set(patch).where(eq(siteSettings.id, ID)).returning()
      await tx.update(users).set({ themePreset: null, updatedAt: new Date() }).where(eq(users.themePreset, id))

      const customPresets = await this.listCustomPresets(tx)
      return { site: this.toDto(updatedSite, customPresets) }
    })

    await this.audit.log({
      action: 'SITE_CUSTOM_PRESET_DELETED',
      actorId: actor.id,
      entityType: 'site_theme_presets',
      entityId: id,
      ip,
    })
    return result
  }

  async getCustomPresetImage(id: string): Promise<{ data: Buffer; mimeType: string }> {
    if (!isCustomThemePresetId(id)) throw AppException.notFound('Không tìm thấy ảnh preset.')
    const [row] = await this.db
      .select({ imageData: siteThemePresets.imageData, imageMime: siteThemePresets.imageMime })
      .from(siteThemePresets)
      .where(eq(siteThemePresets.id, id))
      .limit(1)
    if (!row) throw AppException.notFound('Không tìm thấy ảnh preset.')
    return { data: row.imageData, mimeType: row.imageMime }
  }

  private async normalizeCustomPresetImage(dataUrl: string): Promise<{ buffer: Buffer; mimeType: 'image/webp' }> {
    const match = IMAGE_DATA_URL_RE.exec(dataUrl.trim())
    if (!match || !match[2]) {
      throw AppException.badRequest('Chỉ nhận ảnh nền PNG, JPEG hoặc WebP.')
    }
    const raw = Buffer.from(match[2], 'base64')
    if (!raw.length) {
      throw AppException.badRequest('Dữ liệu ảnh nền trống.')
    }
    try {
      const buffer = await sharp(raw, { limitInputPixels: 32_000_000 })
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer()
      return { buffer, mimeType: 'image/webp' }
    } catch {
      throw AppException.badRequest('Không đọc được ảnh nền. Hãy chọn ảnh PNG, JPEG hoặc WebP hợp lệ.')
    }
  }

  private async listCustomPresets(executor: Pick<Db, 'select'> = this.db): Promise<CustomThemePresetDto[]> {
    const rows = await executor
      .select({
        id: siteThemePresets.id,
        label: siteThemePresets.label,
        imageVersion: siteThemePresets.imageVersion,
        themePrimary: siteThemePresets.themePrimary,
        themePrimarySoft: siteThemePresets.themePrimarySoft,
        themePaper: siteThemePresets.themePaper,
        themeButton: siteThemePresets.themeButton,
        scrimPct: siteThemePresets.scrimPct,
        preferredMode: siteThemePresets.preferredMode,
        createdAt: siteThemePresets.createdAt,
        updatedAt: siteThemePresets.updatedAt,
      })
      .from(siteThemePresets)
      .orderBy(asc(siteThemePresets.createdAt))

    return rows.map((row) => ({
      id: row.id as CustomThemePresetId,
      label: row.label,
      imageUrl: `/api/v1/site-settings/custom-presets/${row.id}/image?v=${row.imageVersion}`,
      theme: {
        primary: row.themePrimary,
        primarySoft: row.themePrimarySoft,
        paper: row.themePaper,
        button: row.themeButton,
      },
      scrimOpacity: Math.max(0.45, Math.min(0.9, row.scrimPct / 100)),
      preferredMode: row.preferredMode === 'dark' ? 'dark' : 'light',
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }))
  }

  private async requireRow(executor: Pick<Db, 'select' | 'insert'> = this.db): Promise<SiteSettingsRow> {
    const [row] = await executor.select().from(siteSettings).where(eq(siteSettings.id, ID)).limit(1)
    if (row) return row
    const d = DEFAULT_SITE_SETTINGS
    const [created] = await executor
      .insert(siteSettings)
      .values({
        id: ID,
        brandName: d.brandName,
        slogan: d.slogan,
        loginHeadline: d.loginHeadline,
        loginIntro: d.loginIntro,
        footerAbout: d.footerAbout,
        supportHeading: d.supportHeading,
        supportDetail: d.supportDetail,
        phone: d.phone,
        address: d.address,
        hours: d.hours,
        channelHeading: d.channelHeading,
        channelDetail: d.channelDetail,
        legalNote: d.legalNote,
        copyright: d.copyright,
        themePrimary: d.theme.primary,
        themePrimarySoft: d.theme.primarySoft,
        themePaper: d.theme.paper,
        themeButton: d.theme.button ?? '#143899',
        backgroundMode: d.backgroundMode,
        themePreset: d.themePreset,
        studentAllowedThemes: [...d.studentAllowedThemes],
        honorBoardEnabled: d.honorBoardEnabled,
      })
      .returning()
    return created
  }

  private toDto(row: SiteSettingsRow, customPresets: CustomThemePresetDto[]): SiteSettingsDto {
    const validCustomIds = new Set<string>(customPresets.map((p) => p.id))
    const isValidPresetId = (id: string): id is ThemePresetId => PRESET_SET.has(id) || validCustomIds.has(id)
    const bgMode: BackgroundMode = row.backgroundMode === 'sky' || row.backgroundMode === 'gradient' ? row.backgroundMode : 'fixed'
    const themePreset: ThemePresetId = isValidPresetId(row.themePreset) ? row.themePreset : 'classic'
    const studentAllowedThemes: ThemePresetId[] = Array.isArray(row.studentAllowedThemes)
      ? [...new Set(row.studentAllowedThemes.filter(isValidPresetId))]
      : [...THEME_PRESET_IDS]
    return {
      brandName: row.brandName,
      slogan: row.slogan,
      loginHeadline: row.loginHeadline,
      loginIntro: row.loginIntro,
      footerAbout: row.footerAbout,
      supportHeading: row.supportHeading,
      supportDetail: row.supportDetail,
      phone: row.phone,
      address: row.address,
      hours: row.hours,
      channelHeading: row.channelHeading,
      channelDetail: row.channelDetail,
      legalNote: row.legalNote,
      copyright: row.copyright,
      theme: { primary: row.themePrimary, primarySoft: row.themePrimarySoft, paper: row.themePaper, button: row.themeButton },
      backgroundMode: bgMode,
      themePreset,
      studentAllowedThemes,
      customThemePresets: customPresets,
      logoUrl: row.logoDataUrl,
      faviconUrl: row.faviconDataUrl,
      honorBoardEnabled: row.honorBoardEnabled,
      updatedAt: row.updatedAt.toISOString(),
    }
  }
}
