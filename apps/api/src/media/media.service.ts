// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth-user.js';
import type { ProjectRole } from '../common/roles.js';
import { withoutUndefined } from '../common/without-undefined.js';
import { Cue, Media, Translation } from '../database/schemas.js';
import type { MediaDocument } from '../database/schemas.js';
import { claim, Transactions } from '../database/transactions.js';
import { Project } from '../database/schemas.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { CreateMediaDto, UpdateMediaDto } from './media.dto.js';

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    @InjectModel(Media.name) private readonly media: Model<Media>,
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
    @InjectModel(Cue.name) private readonly cues: Model<Cue>,
    @InjectModel(Project.name) private readonly projects: Model<Project>,
    private readonly access: ProjectAccessService,
    private readonly transactions: Transactions,
  ) {}

  async create(user: AuthUser, projectId: Types.ObjectId, dto: CreateMediaDto) {
    await this.access.require(projectId, user.id, 'owner');
    const media = await this.transactions.run(
      'media.create',
      async (session) => {
        await claim(
          this.projects,
          { _id: projectId },
          session,
          'Project not found',
        );
        const [created] = await this.media.create(
          [{ ...withoutUndefined(dto), project: projectId }],
          { session },
        );
        return created;
      },
    );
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
    await this.find(user, id, 'owner');
    const media = await this.media.findOneAndUpdate(
      { _id: id },
      { $set: withoutUndefined(dto) },
      { returnDocument: 'after', runValidators: true },
    );
    if (!media) {
      throw new NotFoundException('Media not found');
    }
    return present(media);
  }

  async remove(user: AuthUser, id: Types.ObjectId) {
    const media = await this.find(user, id, 'owner');
    const deleted = await this.transactions.run(
      'media.delete',
      async (session) => {
        await claim(this.media, { _id: id }, session, 'Media not found');
        const translationIds = await this.translations
          .find({ media: id })
          .session(session)
          .distinct('_id');
        const cues = await this.cues.deleteMany(
          { translation: { $in: translationIds } },
          { session },
        );
        await this.translations.deleteMany({ media: id }, { session });
        await this.media.deleteOne({ _id: id }, { session });
        return {
          translations: translationIds.length,
          cues: cues.deletedCount,
        };
      },
    );
    this.logger.log(
      {
        mediaId: id.toString(),
        projectId: media.project.toString(),
        userId: user.id,
        ...deleted,
      },
      'Media deleted',
    );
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
