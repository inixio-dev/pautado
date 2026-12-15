// SPDX-License-Identifier: AGPL-3.0-only
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import type { QcRules } from '@pautado/subtitles';
import { PROJECT_ROLES, TRANSLATION_STATUSES } from '../common/roles.js';
import type { ProjectRole, TranslationStatus } from '../common/roles.js';

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true, trim: true })
  displayName: string;

  @Prop({ required: true, select: false })
  passwordHash: string;

  @Prop({ default: 0 })
  tokenVersion: number;

  @Prop({ type: Date, default: null })
  disabledAt: Date | null;
}
export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);

@Schema({ _id: false })
export class Member {
  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  user: Types.ObjectId;

  @Prop({ type: String, enum: PROJECT_ROLES, required: true })
  role: ProjectRole;
}
const MemberSchema = SchemaFactory.createForClass(Member);

@Schema({ timestamps: true, optimisticConcurrency: true })
export class Project {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ trim: true, default: '' })
  description: string;

  @Prop({ type: [MemberSchema], default: [] })
  members: Member[];

  @Prop({ type: Object, default: {} })
  qcRules: Partial<QcRules>;
}
export type ProjectDocument = HydratedDocument<Project>;
export const ProjectSchema = SchemaFactory.createForClass(Project);
ProjectSchema.index({ 'members.user': 1 });

@Schema({ timestamps: true, collection: 'media' })
export class Media {
  @Prop({
    type: Types.ObjectId,
    ref: Project.name,
    required: true,
    index: true,
  })
  project: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ trim: true, default: '' })
  group: string;

  @Prop({ default: 0 })
  order: number;
}
export type MediaDocument = HydratedDocument<Media>;
export const MediaSchema = SchemaFactory.createForClass(Media);

@Schema({ timestamps: true })
export class Translation {
  @Prop({
    type: Types.ObjectId,
    ref: Project.name,
    required: true,
    index: true,
  })
  project: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Media.name, required: true, index: true })
  media: Types.ObjectId;

  @Prop({ required: true })
  sourceLang: string;

  @Prop({ required: true })
  targetLang: string;

  @Prop({ type: String, enum: TRANSLATION_STATUSES, default: 'in_progress' })
  status: TranslationStatus;
}
export type TranslationDocument = HydratedDocument<Translation>;
export const TranslationSchema = SchemaFactory.createForClass(Translation);

@Schema({ _id: false })
export class UserRef {
  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  user: Types.ObjectId;

  @Prop({ required: true })
  name: string;
}
const UserRefSchema = SchemaFactory.createForClass(UserRef);

@Schema({ _id: false })
export class CueLock extends UserRef {
  @Prop({ required: true })
  expiresAt: Date;
}
const CueLockSchema = SchemaFactory.createForClass(CueLock);

@Schema({ timestamps: true })
export class Cue {
  @Prop({ type: Types.ObjectId, ref: Project.name, required: true })
  project: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Translation.name, required: true })
  translation: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  start: number;

  @Prop({ required: true, min: 0 })
  end: number;

  @Prop({ default: '' })
  source: string;

  @Prop({ default: '' })
  text: string;

  @Prop({ default: 1 })
  version: number;

  @Prop({ type: CueLockSchema, default: null })
  lock: CueLock | null;

  @Prop({ type: UserRefSchema, default: null })
  lastEditedBy: UserRef | null;
}
@Schema({ timestamps: true })
export class Invitation {
  @Prop({
    type: Types.ObjectId,
    ref: Project.name,
    required: true,
    index: true,
  })
  project: Types.ObjectId;

  @Prop({ required: true, unique: true })
  tokenHash: string;

  @Prop({ type: String, enum: PROJECT_ROLES, required: true })
  role: ProjectRole;

  @Prop({ type: UserRefSchema, required: true })
  createdBy: UserRef;

  @Prop({ required: true })
  expiresAt: Date;

  @Prop({ type: Number, default: null })
  maxUses: number | null;

  @Prop({ default: 0 })
  uses: number;
}
export type InvitationDocument = HydratedDocument<Invitation>;
export const InvitationSchema = SchemaFactory.createForClass(Invitation);
InvitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type CueDocument = HydratedDocument<Cue>;
export const CueSchema = SchemaFactory.createForClass(Cue);
CueSchema.index({ translation: 1, start: 1 });
CueSchema.index({ project: 1 });

@Schema({ timestamps: true })
export class PasswordReset {
  @Prop({ type: Types.ObjectId, ref: User.name, required: true, index: true })
  user: Types.ObjectId;

  @Prop({ required: true, unique: true })
  tokenHash: string;

  @Prop({ required: true })
  expiresAt: Date;
}
export const PasswordResetSchema = SchemaFactory.createForClass(PasswordReset);
PasswordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const REPORT_REASONS = [
  'copyright',
  'illegal',
  'abuse',
  'privacy',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

@Schema({ timestamps: true })
export class ContentReport {
  @Prop({ type: String, enum: REPORT_REASONS, required: true })
  reason: ReportReason;

  @Prop({ required: true, trim: true })
  location: string;

  @Prop({ required: true, trim: true })
  details: string;

  @Prop({ required: true, trim: true })
  reporterName: string;

  @Prop({ required: true, lowercase: true, trim: true })
  reporterEmail: string;

  @Prop({ type: Types.ObjectId, ref: User.name, default: null })
  reporter: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  resolvedAt: Date | null;

  @Prop({ type: String, default: null })
  resolution: string | null;
}
export const ContentReportSchema = SchemaFactory.createForClass(ContentReport);
ContentReportSchema.index({ resolvedAt: 1, createdAt: -1 });
