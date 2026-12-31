import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common'
import {
  adminGrantPetItemSchema,
  adminUpsertPetQuestSchema,
  buyPetShopSchema,
  claimPetQuestSchema,
  equipPetSchema,
  equipPetSkinSchema,
  equipPetStageSchema,
  evolvePetSchema,
  feedPetSchema,
  hatchIncubatorSchema,
  startIncubateSchema,
} from '@toeic/shared'
import type { Request } from 'express'
import { clientIp, CurrentUser, Roles, type AuthUser } from '../common/decorators'
import { parse } from '../common/zod'
import { PetsService } from './pets.service'

@Controller()
export class PetsController {
  constructor(private readonly pets: PetsService) {}

  @Roles('STUDENT', 'ADMIN')
  @Get('pets/me')
  me(@CurrentUser() user: AuthUser) {
    return this.pets.getState(user.id, new Date(), user.role)
  }

  @Roles('STUDENT', 'ADMIN')
  @Post('pets/incubators/start')
  startIncubate(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.pets.startIncubate(user.id, parse(startIncubateSchema, body))
  }

  @Roles('STUDENT', 'ADMIN')
  @Post('pets/incubators/hatch')
  hatch(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.pets.hatchIncubator(user.id, parse(hatchIncubatorSchema, body))
  }

  @Roles('STUDENT', 'ADMIN')
  @Post('pets/feed')
  feed(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.pets.feedPet(user.id, parse(feedPetSchema, body))
  }

  @Roles('STUDENT', 'ADMIN')
  @Post('pets/evolve')
  evolve(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.pets.evolvePet(user.id, parse(evolvePetSchema, body))
  }

  @Roles('STUDENT', 'ADMIN')
  @Patch('pets/active')
  setActive(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.pets.setActivePet(user.id, parse(equipPetSchema, body))
  }

  @Roles('STUDENT', 'ADMIN')
  @Patch('pets/skin')
  equipSkin(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.pets.equipSkin(user.id, parse(equipPetSkinSchema, body))
  }

  @Roles('STUDENT', 'ADMIN')
  @Patch('pets/stage')
  setDisplayStage(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.pets.setDisplayStage(user.id, parse(equipPetStageSchema, body))
  }

  @Roles('STUDENT', 'ADMIN')
  @Post('pets/quests/claim')
  claimQuest(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.pets.claimQuest(user.id, parse(claimPetQuestSchema, body))
  }

  @Roles('STUDENT', 'ADMIN')
  @Post('pets/shop/buy')
  buyShop(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.pets.buyShopItem(user.id, parse(buyPetShopSchema, body))
  }

  @Roles('TEACHER', 'ADMIN')
  @Post('admin/pets/grant')
  adminGrant(@CurrentUser() user: AuthUser, @Body() body: unknown, @Req() req: Request) {
    return this.pets.adminGrant({ id: user.id, role: user.role }, parse(adminGrantPetItemSchema, body), clientIp(req))
  }

  @Roles('ADMIN')
  @Get('admin/pets/quests')
  adminListQuests() {
    return this.pets.adminListQuests()
  }

  @Roles('ADMIN')
  @Post('admin/pets/quests')
  adminCreateQuest(@CurrentUser() user: AuthUser, @Body() body: unknown, @Req() req: Request) {
    return this.pets.adminCreateQuest(user.id, parse(adminUpsertPetQuestSchema, body), clientIp(req))
  }

  @Roles('ADMIN')
  @Patch('admin/pets/quests/:id')
  adminUpdateQuest(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.pets.adminUpdateQuest(user.id, id, parse(adminUpsertPetQuestSchema, body), clientIp(req))
  }

  @Roles('ADMIN')
  @Delete('admin/pets/quests/:id')
  @HttpCode(204)
  adminDeleteQuest(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.pets.adminDeleteQuest(user.id, id, clientIp(req))
  }
}
