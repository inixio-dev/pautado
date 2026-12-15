// SPDX-License-Identifier: AGPL-3.0-only
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { CurrentUser } from '../common/auth-user.js';
import type { AuthUser } from '../common/auth-user.js';
import { ObjectIdPipe } from '../common/object-id.js';
import { CuesService } from './cues.service.js';
import { CreateCueDto, UpdateCueDto } from './translations.dto.js';

@Controller()
export class CuesController {
  constructor(private readonly cues: CuesService) {}

  @Get('translations/:translationId/cues')
  list(
    @CurrentUser() user: AuthUser,
    @Param('translationId', ObjectIdPipe) translationId: Types.ObjectId,
  ) {
    return this.cues.list(user, translationId);
  }

  @Post('translations/:translationId/cues')
  create(
    @CurrentUser() user: AuthUser,
    @Param('translationId', ObjectIdPipe) translationId: Types.ObjectId,
    @Body() dto: CreateCueDto,
  ) {
    return this.cues.create(user, translationId, dto);
  }

  @Patch('cues/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Body() dto: UpdateCueDto,
  ) {
    return this.cues.update(user, id, dto);
  }

  @Delete('cues/:id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.cues.remove(user, id);
  }

  @Post('cues/:id/lock')
  @HttpCode(200)
  lock(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.cues.lock(user, id);
  }

  @Delete('cues/:id/lock')
  @HttpCode(200)
  unlock(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.cues.unlock(user, id);
  }
}
