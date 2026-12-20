// SPDX-License-Identifier: AGPL-3.0-only
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth-user.js';
import { hasRole } from '../common/roles.js';
import type { Env } from '../config/env.js';
import { Cue, Translation } from '../database/schemas.js';
import { Transactions } from '../database/transactions.js';
import type { Session } from '../database/transactions.js';
import { Metrics } from '../observability/metrics.js';
import type { CueDocument } from '../database/schemas.js';
import { CollaborationGateway } from '../realtime/collaboration.gateway.js';
import { presentCue } from './present.js';
import { TranslationAccessService } from './translation-access.service.js';
import type { TranslationContext } from './translation-access.service.js';
import { CreateCueDto, UpdateCueDto } from './translations.dto.js';

@Injectable()
export class CuesService {
  private readonly lockTtlMs: number;

  constructor(
    @InjectModel(Cue.name) private readonly cues: Model<Cue>,
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
    private readonly access: TranslationAccessService,
    private readonly realtime: CollaborationGateway,
    private readonly transactions: Transactions,
    private readonly metrics: Metrics,
    config: ConfigService<Env, true>,
  ) {
    this.lockTtlMs = config.get('CUE_LOCK_TTL_SECONDS', { infer: true }) * 1000;
  }

  async list(user: AuthUser, translationId: Types.ObjectId) {
    await this.access.translation(user, translationId);
    const cues = await this.cues
      .find({ translation: translationId })
      .sort({ start: 1, _id: 1 });
    const now = new Date();
    return cues.map((cue) => presentCue(cue, now));
  }

  async create(
    user: AuthUser,
    translationId: Types.ObjectId,
    dto: CreateCueDto,
  ) {
    const context = await this.access.translation(user, translationId);
    this.access.assertCanEdit(context);
    assertTiming(dto.start, dto.end);
    const cue = await this.transactions.run('cue.create', async (session) => {
      await this.claimEditable(context, session);
      const [created] = await this.cues.create(
        [
          {
            project: context.translation.project,
            translation: translationId,
            start: dto.start,
            end: dto.end,
            source: dto.source ?? '',
            text: dto.text ?? '',
            lastEditedBy: userRef(user),
          },
        ],
        { session },
      );
      return created;
    });
    return this.publish('cue.created', cue);
  }

  async lock(user: AuthUser, id: Types.ObjectId) {
    this.access.assertCanEdit(await this.access.cue(user, id));
    const now = new Date();
    const cue = await this.cues.findOneAndUpdate(
      { _id: id, ...freeOrMine(user, now) },
      {
        $set: {
          lock: {
            ...userRef(user),
            expiresAt: new Date(now.getTime() + this.lockTtlMs),
          },
        },
      },
      { returnDocument: 'after' },
    );
    if (!cue) {
      this.metrics.cueWrites.inc({ action: 'lock', result: 'conflict' });
      throw await this.lockedConflict(id);
    }
    this.metrics.cueWrites.inc({ action: 'lock', result: 'ok' });
    return this.publish('cue.locked', cue);
  }

  async unlock(user: AuthUser, id: Types.ObjectId) {
    const { role } = await this.access.cue(user, id);
    const filter = hasRole(role, 'reviewer')
      ? { _id: id }
      : { _id: id, ...freeOrMine(user, new Date()) };
    const cue = await this.cues.findOneAndUpdate(
      filter,
      { $set: { lock: null } },
      { returnDocument: 'after' },
    );
    if (!cue) {
      throw await this.lockedConflict(id);
    }
    return this.publish('cue.unlocked', cue);
  }

  async update(user: AuthUser, id: Types.ObjectId, dto: UpdateCueDto) {
    const context = await this.access.cue(user, id);
    this.access.assertCanEdit(context);
    if (dto.source !== undefined && !hasRole(context.role, 'reviewer')) {
      throw new ForbiddenException(
        'Changing the original text needs the reviewer role',
      );
    }
    assertTiming(dto.start ?? context.cue.start, dto.end ?? context.cue.end);

    if (typeof dto.version !== 'number' || !Number.isFinite(dto.version)) {
      throw new BadRequestException('version must be a finite number');
    }
    if (dto.release !== undefined && typeof dto.release !== 'boolean') {
      throw new BadRequestException('release must be a boolean');
    }
    const version = dto.version;
    const release = dto.release === true;

    const now = new Date();
    const changes: Partial<Cue> = { lastEditedBy: userRef(user) };
    if (dto.text !== undefined) changes.text = dto.text;
    if (dto.start !== undefined) changes.start = dto.start;
    if (dto.end !== undefined) changes.end = dto.end;
    if (dto.source !== undefined) changes.source = dto.source;

    const cue = await this.transactions.run('cue.update', async (session) => {
      await this.claimEditable(context, session);
      return this.cues.findOneAndUpdate(
        {
          _id: id,
          version,
          'lock.user': new Types.ObjectId(user.id),
          'lock.expiresAt': { $gt: now },
        },
        {
          $set: {
            ...changes,
            ...(release
              ? { lock: null }
              : {
                  'lock.expiresAt': new Date(now.getTime() + this.lockTtlMs),
                }),
          },
          $inc: { version: 1 },
        },
        { returnDocument: 'after', session },
      );
    });
    if (!cue) {
      this.metrics.cueWrites.inc({ action: 'save', result: 'conflict' });
      throw await this.updateConflict(user, id, dto.version);
    }
    this.metrics.cueWrites.inc({ action: 'save', result: 'ok' });
    return this.publish('cue.updated', cue);
  }

  async remove(user: AuthUser, id: Types.ObjectId) {
    const context = await this.access.cue(user, id);
    this.access.assertCanEdit(context);
    const result = await this.transactions.run(
      'cue.delete',
      async (session) => {
        await this.claimEditable(context, session);
        return this.cues.deleteOne(
          { _id: id, ...freeOrMine(user, new Date()) },
          { session },
        );
      },
    );
    if (result.deletedCount === 0) {
      throw await this.lockedConflict(id);
    }
    this.realtime.emit(context.translation.id as string, 'cue.deleted', {
      id: id.toString(),
    });
  }

  /**
   * Takes the translation into the transaction and checks its status again:
   * the access check ran before it, and the translation may have been
   * approved meanwhile.
   */
  private async claimEditable(context: TranslationContext, session: Session) {
    const current = await this.translations
      .findOneAndUpdate(
        { _id: context.translation._id },
        { $inc: { __v: 1 } },
        { session, timestamps: false, returnDocument: 'after' },
      )
      .lean();
    if (!current) {
      throw new NotFoundException('Translation not found');
    }
    this.access.assertStatusAllowsEdit(current.status, context.role);
  }

  private publish(
    event: 'cue.created' | 'cue.updated' | 'cue.locked' | 'cue.unlocked',
    cue: CueDocument,
  ) {
    const presented = presentCue(cue);
    this.realtime.emit(presented.translationId, event, presented);
    return presented;
  }

  private async lockedConflict(id: Types.ObjectId) {
    const cue = await this.cues.findById(id);
    if (!cue) {
      return new NotFoundException('Cue not found');
    }
    return new ConflictException({
      message: `${cue.lock?.name ?? 'Someone'} is editing this cue`,
      cue: presentCue(cue),
    });
  }

  private async updateConflict(
    user: AuthUser,
    id: Types.ObjectId,
    version: number,
  ) {
    const cue = await this.cues.findById(id);
    if (!cue) {
      return new NotFoundException('Cue not found');
    }
    const lockedByMe =
      cue.lock?.user.equals(user.id) && cue.lock.expiresAt > new Date();
    const message = !lockedByMe
      ? 'Lock the cue before editing it (your lock may have expired)'
      : `The cue changed since version ${version}; review the current text and save again`;
    return new ConflictException({ message, cue: presentCue(cue) });
  }
}

function userRef(user: AuthUser) {
  return { user: new Types.ObjectId(user.id), name: user.name };
}

function freeOrMine(user: AuthUser, now: Date) {
  return {
    $or: [
      { lock: null },
      { 'lock.expiresAt': { $lte: now } },
      { 'lock.user': new Types.ObjectId(user.id) },
    ],
  };
}

function assertTiming(start: number, end: number) {
  if (end <= start) {
    throw new BadRequestException('end must be after start');
  }
}
