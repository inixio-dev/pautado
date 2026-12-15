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
import { CreateMediaDto, UpdateMediaDto } from './media.dto.js';
import { MediaService } from './media.service.js';

@Controller()
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('projects/:projectId/media')
  create(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ObjectIdPipe) projectId: Types.ObjectId,
    @Body() dto: CreateMediaDto,
  ) {
    return this.media.create(user, projectId, dto);
  }

  @Get('projects/:projectId/media')
  list(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ObjectIdPipe) projectId: Types.ObjectId,
  ) {
    return this.media.list(user, projectId);
  }

  @Get('media/:id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.media.get(user, id);
  }

  @Patch('media/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Body() dto: UpdateMediaDto,
  ) {
    return this.media.update(user, id, dto);
  }

  @Delete('media/:id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.media.remove(user, id);
  }
}
