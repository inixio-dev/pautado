// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth-user.js';
import type { ProjectRole } from '../common/roles.js';
import { withoutUndefined } from '../common/without-undefined.js';
import { Cue, Media, Translation } from '../database/schemas.js';
import type { MediaDocument } from '../database/schemas.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { CreateMediaDto, UpdateMediaDto } from './media.dto.js';

@Injectable()
export class MediaService {
  constructor(
    @InjectModel(Media.name) private readonly media: Model<Media>,
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
    @InjectModel(Cue.name) private readonly cues: Model<Cue>,
    private readonly access: ProjectAccessService,
  ) {}

  async create(user: AuthUser, projectId: Types.ObjectId, dto: CreateMediaDto) {
    await this.access.require(projectId, user.id, 'owner');
    const media = await this.media.create({
      ...withoutUndefined(dto),
      project: projectId,
    });
    return present(media);
  }

  async list(user: AuthUser, projectId: Types.ObjectId) {
    await this.access.require(projectId, user.id);
    const media = await this.media
      .find({ project: projectId })
      .sort({ group: 1, order: 1, title: 1 });
    return media.map(present);
  }

  async get(user: AuthUser, id: Types.ObjectId) {
    return present(await this.find(user, id));
  }

  async update(user: AuthUser, id: Types.ObjectId, dto: UpdateMediaDto) {
    const media = await this.find(user, id, 'owner');
    media.set(withoutUndefined(dto));
    await media.save();
    return present(media);
  }

  async remove(user: AuthUser, id: Types.ObjectId) {
    await this.find(user, id, 'owner');
    const translationIds = await this.translations
      .find({ media: id })
      .distinct('_id');
    await this.cues.deleteMany({ translation: { $in: translationIds } });
    await this.translations.deleteMany({ media: id });
    await this.media.deleteOne({ _id: id });
  }

  private async find(
    user: AuthUser,
    id: Types.ObjectId,
    minimum: ProjectRole = 'translator',
  ) {
    const media = await this.media.findById(id);
    if (!media) {
      throw new NotFoundException('Media not found');
    }
    await this.access.require(media.project, user.id, minimum);
    return media;
  }
}

function present(media: MediaDocument) {
  return {
    id: media.id as string,
    projectId: media.project.toString(),
    title: media.title,
    group: media.group,
    order: media.order,
  };
}
