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
import {
  AddMemberDto,
  CreateProjectDto,
  UpdateMemberDto,
  UpdateProjectDto,
} from './projects.dto.js';
import { ProjectsService } from './projects.service.js';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateProjectDto) {
    return this.projects.create(user, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.projects.listMine(user);
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.projects.get(user, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projects.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.projects.remove(user, id);
  }

  @Post(':id/members')
  addMember(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Body() dto: AddMemberDto,
  ) {
    return this.projects.addMember(user, id, dto);
  }

  @Patch(':id/members/:userId')
  updateMember(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Param('userId', ObjectIdPipe) userId: Types.ObjectId,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.projects.updateMember(user, id, userId, dto);
  }

  @Delete(':id/members/:userId')
  @HttpCode(204)
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('id', ObjectIdPipe) id: Types.ObjectId,
    @Param('userId', ObjectIdPipe) userId: Types.ObjectId,
  ) {
    return this.projects.removeMember(user, id, userId);
  }
}
