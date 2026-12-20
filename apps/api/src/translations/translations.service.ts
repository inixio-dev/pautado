// SPDX-License-Identifier: AGPL-3.0-only
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  checkCues,
  decodeSubtitleFile,
  detectFormat,
  MAX_CUE_TEXT,
  parseSubtitles,
  serializeSubtitles,
} from '@pautado/subtitles';
import type { SubtitleFormat } from '@pautado/subtitles';
import type { AuthUser } from '../common/auth-user.js';
import { effectiveQcRules } from '../common/qc-rules.js';
import { hasRole, STATUS_TRANSITIONS } from '../common/roles.js';
import type { TranslationStatus } from '../common/roles.js';
import { Cue, Media, Translation } from '../database/schemas.js';
import { claim, Transactions } from '../database/transactions.js';
import { Metrics } from '../observability/metrics.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { CollaborationGateway } from '../realtime/collaboration.gateway.js';
import { presentTranslation, toSubtitleCue } from './present.js';
import type { Progress } from './present.js';
import { TranslationAccessService } from './translation-access.service.js';
import { CreateTranslationDto, ExportQueryDto } from './translations.dto.js';

const SORT_CUES = { start: 1, _id: 1 } as const;

export interface UploadedSubtitle {
  buffer: Buffer;
}

@Injectable()
export class TranslationsService {
  private readonly logger = new Logger(TranslationsService.name);

  constructor(
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
    @InjectModel(Media.name) private readonly media: Model<Media>,
    @InjectModel(Cue.name) private readonly cues: Model<Cue>,
    private readonly projectAccess: ProjectAccessService,
    private readonly access: TranslationAccessService,
    private readonly realtime: CollaborationGateway,
    private readonly transactions: Transactions,
    private readonly metrics: Metrics,
  ) {}

  async create(
    user: AuthUser,
    mediaId: Types.ObjectId,
    dto: CreateTranslationDto,
  ) {
    const media = await this.media.findById(mediaId);
    if (!media) {
      throw new NotFoundException('Media not found');
    }
    await this.projectAccess.require(media.project, user.id, 'reviewer');
    const translation = await this.transactions.run(
      'translation.create',
      async (session) => {
        await claim(this.media, { _id: media._id }, session, 'Media not found');
        const [created] = await this.translations.create(
          [
            {
              project: media.project,
              media: media._id,
              sourceLang: dto.sourceLang,
              targetLang: dto.targetLang,
            },
          ],
          { session },
        );
        return created;
      },
    );
    return presentTranslation(translation);
  }

  async listForMedia(user: AuthUser, mediaId: Types.ObjectId) {
    const media = await this.media.findById(mediaId);
    if (!media) {
      throw new NotFoundException('Media not found');
    }
    await this.projectAccess.require(media.project, user.id);
    const translations = await this.translations
      .find({ media: mediaId })
      .sort({ createdAt: 1 });
    const progress = await this.progress(translations.map((t) => t._id));
    return translations.map((t) =>
      presentTranslation(t, progress.get(t.id as string)),
    );
  }

  async get(user: AuthUser, id: Types.ObjectId) {
    const { translation } = await this.access.translation(user, id);
    const progress = await this.progress([translation._id]);
    return presentTranslation(
      translation,
      progress.get(translation.id as string),
    );
  }

  async remove(user: AuthUser, id: Types.ObjectId) {
    await this.access.translation(user, id, 'owner');
    const cues = await this.transactions.run(
      'translation.delete',
      async (session) => {
        await claim(
          this.translations,
          { _id: id },
          session,
          'Translation not found',
        );
        const { deletedCount } = await this.cues.deleteMany(
          { translation: id },
          { session },
        );
        await this.translations.deleteOne({ _id: id }, { session });
        return deletedCount;
      },
    );
    this.logger.log(
      { translationId: id.toString(), userId: user.id, cues },
      'Translation deleted',
    );
  }

  async setStatus(
    user: AuthUser,
    id: Types.ObjectId,
    status: TranslationStatus,
  ) {
    const { translation, role } = await this.access.translation(user, id);
    const required = STATUS_TRANSITIONS[translation.status][status];
    if (!required) {
      throw new BadRequestException(
        `Cannot go from ${translation.status} to ${status}`,
      );
    }
    if (!hasRole(role, required)) {
      throw new ForbiddenException(
        `Moving to ${status} needs the ${required} role`,
      );
    }
    const updated = await this.translations.findOneAndUpdate(
      { _id: id, status: translation.status },
      { $set: { status } },
      { returnDocument: 'after' },
    );
    if (!updated) {
      throw new ConflictException(
        'The status changed meanwhile; reload and try again',
      );
    }
    this.realtime.emit(updated.id as string, 'translation.status', { status });
    return presentTranslation(
      updated,
      (await this.progress([updated._id])).get(updated.id as string),
    );
  }

  async import(
    user: AuthUser,
    id: Types.ObjectId,
    file: UploadedSubtitle | undefined,
    formatHint?: SubtitleFormat,
  ) {
    if (!file) {
      throw new BadRequestException(
        'Send the subtitle file in the "file" field',
      );
    }
    const context = await this.access.translation(user, id, 'reviewer');
    this.assertImportable(context.translation.status);

    const { text, encoding } = decodeSubtitleFile(file.buffer);
    const format = formatHint ?? detectFormat(text);
    if (!format) {
      this.metrics.imports.inc({ result: 'rejected' });
      throw new BadRequestException('Not an SRT or WebVTT file');
    }
    const { cues, warnings } = parseSubtitles(text, format);
    if (cues.length === 0) {
      this.metrics.imports.inc({ result: 'rejected' });
      throw new BadRequestException({
        message: 'The file has no readable subtitles',
        warnings,
      });
    }
    const tooLong = cues.findIndex((cue) => cue.text.length > MAX_CUE_TEXT);
    if (tooLong !== -1) {
      this.metrics.imports.inc({ result: 'rejected' });
      throw new BadRequestException(
        `Subtitle ${tooLong + 1} is longer than ${MAX_CUE_TEXT} characters`,
      );
    }

    const replaced = await this.transactions.run(
      'translation.import',
      async (session) => {
        const current = await this.translations
          .findOneAndUpdate(
            { _id: id },
            { $inc: { __v: 1 } },
            { session, timestamps: false, returnDocument: 'after' },
          )
          .lean();
        if (!current) {
          throw new NotFoundException('Translation not found');
        }
        this.assertImportable(current.status);
        const lockedByOthers = await this.cues
          .exists({
            translation: id,
            'lock.expiresAt': { $gt: new Date() },
            'lock.user': { $ne: new Types.ObjectId(user.id) },
          })
          .session(session);
        if (lockedByOthers) {
          throw new ConflictException(
            'Someone is editing this translation; ask them to release their cues',
          );
        }
        const { deletedCount } = await this.cues.deleteMany(
          { translation: id },
          { session },
        );
        await this.cues.insertMany(
          cues.map((cue) => ({
            project: context.translation.project,
            translation: id,
            start: cue.start,
            end: cue.end,
            source: cue.text,
            text: '',
          })),
          { session },
        );
        return deletedCount;
      },
    );

    this.metrics.imports.inc({ result: 'imported' });
    this.logger.log(
      {
        translationId: id.toString(),
        userId: user.id,
        imported: cues.length,
        replaced,
        format,
        encoding,
        warnings: warnings.length,
      },
      'Subtitles imported',
    );
    this.realtime.emit(id.toString(), 'cues.replaced', { count: cues.length });
    return { imported: cues.length, format, encoding, warnings };
  }

  async export(user: AuthUser, id: Types.ObjectId, query: ExportQueryDto) {
    const { translation } = await this.access.translation(user, id);
    const [cues, media] = await Promise.all([
      this.cues.find({ translation: id }).sort(SORT_CUES),
      this.media.findById(translation.media),
    ]);
    const body = serializeSubtitles(
      cues.map((cue) => toSubtitleCue(cue, query.content)),
      query.format,
      {
        emptyCues: query.emptyCues,
        lineEnding: query.lineEnding === 'crlf' ? '\r\n' : '\n',
      },
    );
    const lang =
      query.content === 'source'
        ? translation.sourceLang
        : translation.targetLang;
    return {
      body,
      filename: `${safeFilename(media?.title ?? 'subtitles')} (${lang}).${query.format}`,
      contentType: query.format === 'vtt' ? 'text/vtt' : 'application/x-subrip',
    };
  }

  async qc(user: AuthUser, id: Types.ObjectId, content: 'text' | 'source') {
    const { project } = await this.access.translation(user, id);
    const cues = await this.cues.find({ translation: id }).sort(SORT_CUES);
    const rules = effectiveQcRules(project.qcRules);
    const issues = checkCues(
      cues.map((cue) => toSubtitleCue(cue, content)),
      rules,
    );
    return {
      rules,
      issues: issues.map(({ cue, ...issue }) => ({
        cueId: cues[cue].id as string,
        ...issue,
      })),
    };
  }

  private assertImportable(status: TranslationStatus) {
    if (status !== 'in_progress') {
      this.metrics.imports.inc({ result: 'rejected' });
      throw new ForbiddenException(
        'Cues can only be imported while the translation is in progress',
      );
    }
  }

  private async progress(
    ids: Types.ObjectId[],
  ): Promise<Map<string, Progress>> {
    const rows = await this.cues.aggregate<{ _id: Types.ObjectId } & Progress>([
      { $match: { translation: { $in: ids } } },
      {
        $group: {
          _id: '$translation',
          total: { $sum: 1 },
          translated: {
            $sum: {
              $cond: [
                { $gt: [{ $strLenCP: { $trim: { input: '$text' } } }, 0] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);
    return new Map(
      rows.map((r) => [
        r._id.toString(),
        { total: r.total, translated: r.translated },
      ]),
    );
  }
}

function safeFilename(value: string): string {
  return (
    value
      .replace(/[^\p{L}\p{N} ._()-]+/gu, '_')
      .replace(/^\.+/, '')
      .slice(0, 150) || 'subtitles'
  );
}
