// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ContentReport,
  Cue,
  Invitation,
  Media,
  PasswordReset,
  Project,
  Translation,
  User,
} from '../database/schemas.js';

interface Timestamps {
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Everything this instance keeps about one person, for the right of access
 * and to data portability (GDPR articles 15 and 20). Secrets are left out:
 * the password hash and the hashes of reset and invitation links.
 */
@Injectable()
export class PersonalDataService {
  private readonly logger = new Logger(PersonalDataService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Project.name) private readonly projects: Model<Project>,
    @InjectModel(Media.name) private readonly media: Model<Media>,
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
    @InjectModel(Cue.name) private readonly cues: Model<Cue>,
    @InjectModel(Invitation.name)
    private readonly invitations: Model<Invitation>,
    @InjectModel(PasswordReset.name)
    private readonly resets: Model<PasswordReset>,
    @InjectModel(ContentReport.name)
    private readonly reports: Model<ContentReport>,
  ) {}

  async export(userId: string) {
    const id = new Types.ObjectId(userId);
    const user = await this.users.findById(id).lean<User & Timestamps>();
    if (!user) {
      throw new NotFoundException('Account not found');
    }

    const [projects, cues, invitations, resets, reports] = await Promise.all([
      this.projects
        .find({ 'members.user': id })
        .select('name description members createdAt')
        .lean<(Project & Timestamps & { _id: Types.ObjectId })[]>(),
      this.cues
        .find({ $or: [{ 'lastEditedBy.user': id }, { 'lock.user': id }] })
        .sort({ translation: 1, start: 1 })
        .lean<(Cue & Timestamps & { _id: Types.ObjectId })[]>(),
      this.invitations
        .find({ 'createdBy.user': id })
        .select('project role expiresAt maxUses uses createdAt')
        .lean<(Invitation & Timestamps)[]>(),
      this.resets
        .find({ user: id })
        .select('expiresAt createdAt')
        .lean<(PasswordReset & Timestamps)[]>(),
      this.reports
        .find({ $or: [{ reporter: id }, { reporterEmail: user.email }] })
        .sort({ createdAt: 1 })
        .lean<(ContentReport & Timestamps)[]>(),
    ]);

    const projectNames = new Map(
      projects.map((p) => [p._id.toString(), p.name]),
    );
    const translationIds = [
      ...new Set(cues.map((cue) => cue.translation.toString())),
    ];
    const translations = await this.translations
      .find({ _id: { $in: translationIds } })
      .select('media sourceLang targetLang')
      .lean<(Translation & { _id: Types.ObjectId })[]>();
    const media = await this.media
      .find({ _id: { $in: translations.map((t) => t.media) } })
      .select('title')
      .lean<(Media & { _id: Types.ObjectId })[]>();
    const mediaTitles = new Map(media.map((m) => [m._id.toString(), m.title]));
    const translationNames = new Map(
      translations.map((t) => [
        t._id.toString(),
        `${mediaTitles.get(t.media.toString()) ?? ''} (${t.sourceLang} → ${t.targetLang})`,
      ]),
    );

    this.logger.log({ userId }, 'Personal data exported');
    return {
      exportedAt: new Date().toISOString(),
      account: {
        id: userId,
        email: user.email,
        displayName: user.displayName,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        disabledAt: user.disabledAt,
      },
      projects: projects.map((p) => ({
        id: p._id.toString(),
        name: p.name,
        description: p.description,
        role: p.members.find((m) => m.user.equals(id))?.role,
        createdAt: p.createdAt,
      })),
      subtitles: cues.map((cue) => ({
        id: cue._id.toString(),
        project: projectNames.get(cue.project.toString()) ?? null,
        translation: translationNames.get(cue.translation.toString()) ?? null,
        start: cue.start,
        end: cue.end,
        source: cue.source,
        text: cue.text,
        lastEditedByYou: cue.lastEditedBy?.user.equals(id) ?? false,
        lockedByYouUntil: cue.lock?.user.equals(id) ? cue.lock.expiresAt : null,
        updatedAt: cue.updatedAt,
      })),
      invitationsCreated: invitations.map((invitation) => ({
        project: projectNames.get(invitation.project.toString()) ?? null,
        role: invitation.role,
        uses: invitation.uses,
        maxUses: invitation.maxUses,
        createdAt: invitation.createdAt,
        expiresAt: invitation.expiresAt,
      })),
      passwordResetRequests: resets.map((reset) => ({
        createdAt: reset.createdAt,
        expiresAt: reset.expiresAt,
      })),
      contentReports: reports.map((report) => ({
        reason: report.reason,
        location: report.location,
        details: report.details,
        reporterName: report.reporterName,
        reporterEmail: report.reporterEmail,
        createdAt: report.createdAt,
        resolvedAt: report.resolvedAt,
        resolution: report.resolution,
      })),
    };
  }
}
