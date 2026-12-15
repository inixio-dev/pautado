// SPDX-License-Identifier: AGPL-3.0-only
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { hasRole } from '../common/roles.js';
import type { ProjectRole } from '../common/roles.js';
import { Project } from '../database/schemas.js';
import type { ProjectDocument } from '../database/schemas.js';

@Injectable()
export class ProjectAccessService {
  constructor(
    @InjectModel(Project.name) private readonly projects: Model<Project>,
  ) {}

  async require(
    projectId: Types.ObjectId | string,
    userId: string,
    minimum: ProjectRole = 'translator',
  ): Promise<{ project: ProjectDocument; role: ProjectRole }> {
    const project = await this.projects.findById(projectId);
    const role = project?.members.find((m) => m.user.equals(userId))?.role;
    if (!project || !role) {
      throw new NotFoundException('Project not found');
    }
    if (!hasRole(role, minimum)) {
      throw new ForbiddenException(
        `This needs the ${minimum} role in the project`,
      );
    }
    return { project, role };
  }
}
