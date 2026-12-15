// SPDX-License-Identifier: AGPL-3.0-only
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Types } from 'mongoose';
import { CurrentUser, Public } from '../common/auth-user.js';
import type { AuthUser } from '../common/auth-user.js';
import { ObjectIdPipe } from '../common/object-id.js';
import { CreateInvitationDto } from './invitations.dto.js';
import { InvitationsService } from './invitations.service.js';

const LOOKUP_LIMIT = { default: { limit: 30, ttl: 60_000 } };

@Controller()
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post('projects/:id/invitations')
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Body() dto: CreateInvitationDto,
  ) {
    return this.invitations.create(user, id, dto);
  }

  @Get('projects/:id/invitations')
  list(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.invitations.list(user, id);
  }

  @Delete('projects/:id/invitations/:invitationId')
  @HttpCode(204)
  revoke(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Param('invitationId', ObjectIdPipe) invitationId: Types.ObjectId,
  ) {
    return this.invitations.revoke(user, id, invitationId);
  }

  @Public()
  @Throttle(LOOKUP_LIMIT)
  @Get('invitations/:token')
  preview(@Param('token') token: string) {
    return this.invitations.preview(token);
  }

  @Throttle(LOOKUP_LIMIT)
  @Post('invitations/:token/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    return this.invitations.accept(user, token);
  }
}
