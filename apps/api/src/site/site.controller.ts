import { Body, Controller, Delete, Get, Header, Param, Patch, Post, Put, Req, StreamableFile } from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'
import { createCustomThemePresetSchema, updateCustomThemePresetSchema, updateSiteSettingsSchema } from '@toeic/shared'
import type { Request } from 'express'
import { clientIp, CurrentUser, Public, Roles, type AuthUser } from '../common/decorators'
import { parse } from '../common/zod'
import { SiteService } from './site.service'

@Controller('site-settings')
export class SiteController {
  constructor(private readonly site: SiteService) {}

  @Public()
  @SkipThrottle()
  @Get()
  get() {
    return this.site.get()
  }

  @Roles('ADMIN')
  @Put()
  update(@CurrentUser() user: AuthUser, @Body() body: unknown, @Req() req: Request) {
    return this.site.update({ id: user.id }, parse(updateSiteSettingsSchema, body), clientIp(req))
  }

  @Roles('ADMIN')
  @Post('custom-presets')
  createCustomPreset(@CurrentUser() user: AuthUser, @Body() body: unknown, @Req() req: Request) {
    return this.site.createCustomPreset({ id: user.id }, parse(createCustomThemePresetSchema, body), clientIp(req))
  }

  @Roles('ADMIN')
  @Patch('custom-presets/:id')
  updateCustomPreset(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.site.updateCustomPreset({ id: user.id }, id, parse(updateCustomThemePresetSchema, body), clientIp(req))
  }

  @Roles('ADMIN')
  @Delete('custom-presets/:id')
  deleteCustomPreset(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.site.deleteCustomPreset({ id: user.id }, id, clientIp(req))
  }

  @Public()
  @SkipThrottle()
  @Get('custom-presets/:id/image')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('X-Content-Type-Options', 'nosniff')
  async customPresetImage(@Param('id') id: string) {
    const { data, mimeType } = await this.site.getCustomPresetImage(id)
    return new StreamableFile(data, { type: mimeType })
  }
}
