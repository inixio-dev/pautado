// SPDX-License-Identifier: AGPL-3.0-only
export const PROJECT_ROLES = ['translator', 'reviewer', 'owner'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export function hasRole(role: ProjectRole, required: ProjectRole): boolean {
  return PROJECT_ROLES.indexOf(role) >= PROJECT_ROLES.indexOf(required);
}

export const TRANSLATION_STATUSES = [
  'in_progress',
  'in_review',
  'approved',
] as const;
export type TranslationStatus = (typeof TRANSLATION_STATUSES)[number];

export const STATUS_TRANSITIONS: Record<
  TranslationStatus,
  Partial<Record<TranslationStatus, ProjectRole>>
> = {
  in_progress: { in_review: 'translator' },
  in_review: { in_progress: 'reviewer', approved: 'reviewer' },
  approved: { in_review: 'owner' },
};

export const EDIT_ROLE_BY_STATUS: Record<
  TranslationStatus,
  ProjectRole | null
> = {
  in_progress: 'translator',
  in_review: 'reviewer',
  approved: null,
};
