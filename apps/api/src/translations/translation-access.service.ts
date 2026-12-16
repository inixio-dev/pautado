// SPDX-License-Identifier: AGPL-3.0-only
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth-user.js';
import { EDIT_ROLE_BY_STATUS, hasRole } from '../common/roles.js';
import type { ProjectRole, TranslationStatus } from '../common/roles.js';
import { Cue, Translation } from '../database/schemas.js';
import type {
  CueDocument,
  ProjectDocument,
  TranslationDocument,
} from '../database/schemas.js';
import { ProjectAccessService } from '../projects/project-access.service.js';

export interface TranslationContext {
  translation: TranslationDocument;
  project: ProjectDocument;
  role: ProjectRole;
}

@Injectable()
export class TranslationAccessService {
  constructor(
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
    @InjectModel(Cue.name) private readonly cues: Model<Cue>,
    private readonly access: ProjectAccessService,
  ) {}

  async translation(
    user: AuthUser,
    id: Types.ObjectId,
    minimum: ProjectRole = 'translator',
  ): Promise<TranslationContext> {
    const translation = await this.translations.findById(id);
    if (!translation) {
      throw new NotFoundException('Translation not found');
    }
    const { project, role } = await this.access.require(
      translation.project,
      user.id,
      minimum,
    );
    return { translation, project, role };
  }

  async cue(
    user: AuthUser,
    id: Types.ObjectId,
  ): Promise<TranslationContext & { cue: CueDocument }> {
    const cue = await this.cues.findById(id);
    if (!cue) {
      throw new NotFoundException('Cue not found');
    }
    return { cue, ...(await this.translation(user, cue.translation)) };
  }

  assertCanEdit({ translation, role }: TranslationContext) {
    this.assertStatusAllowsEdit(translation.status, role);
  }

  assertStatusAllowsEdit(status: TranslationStatus, role: ProjectRole) {
    const required = EDIT_ROLE_BY_STATUS[status];
    if (required === null) {
      throw new ForbiddenException(
        'The translation is approved; reopen it to make changes',
      );
    }
    if (!hasRole(role, required)) {
      throw new ForbiddenException(
        `While ${status}, editing needs the ${required} role`,
      );
    }
  }
}
