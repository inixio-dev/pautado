// SPDX-License-Identifier: AGPL-3.0-only
import type { QcRules } from '@pautado/subtitles';

export type ProjectRole = 'translator' | 'reviewer' | 'owner';
export type TranslationStatus = 'in_progress' | 'in_review' | 'approved';
export type SubtitleFormat = 'srt' | 'vtt';

export interface Member {
  userId: string;
  displayName: string;
  email: string;
  role: ProjectRole;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  qcRules: QcRules;
  members: Member[];
}

export interface ProjectInput {
  name?: string;
  description?: string;
  qcRules?: Partial<QcRules>;
}

export interface Media {
  id: string;
  projectId: string;
  title: string;
  group?: string;
  order?: number;
}

export interface MediaInput {
  title: string;
  group?: string;
  order?: number;
}

export interface Translation {
  id: string;
  projectId: string;
  mediaId: string;
  sourceLang: string;
  targetLang: string;
  status: TranslationStatus;
  progress: { total: number; translated: number };
}

export interface UserRef {
  userId: string;
  name: string;
}

export interface CueLock extends UserRef {
  expiresAt: string;
}

export interface Cue {
  id: string;
  translationId: string;
  start: number;
  end: number;
  source: string;
  text: string;
  version: number;
  lock: CueLock | null;
  lastEditedBy: UserRef | null;
}

export interface Invitation {
  id: string;
  projectId: string;
  role: ProjectRole;
  createdBy: UserRef;
  expiresAt: string;
  maxUses: number | null;
  uses: number;
}

export interface CreatedInvitation extends Invitation {
  token: string;
}

export interface InvitationInput {
  role: ProjectRole;
  expiresInDays: number;
  maxUses?: number;
}

export interface InvitationPreview {
  projectName: string;
  role: ProjectRole;
  invitedBy: string;
  expiresAt: string;
}

export interface ImportResult {
  imported: number;
  format: SubtitleFormat;
  encoding: string;
  warnings: { line: number; message: string }[];
}

export interface InstanceInfo {
  publicUrl: string | null;
  operator: string | null;
  contactEmail: string | null;
  legalNotice: string | null;
  dataLocation: string | null;
  registrationOpen: boolean;
  passwordReset: boolean;
  version: string;
  sourceCodeUrl: string;
}

export interface BlockingProject {
  id: string;
  name: string;
}

export type ReportReason = 'copyright' | 'illegal' | 'abuse' | 'privacy' | 'other';

export interface ReportInput {
  reason: ReportReason;
  location: string;
  details: string;
  reporterName: string;
  reporterEmail: string;
}
