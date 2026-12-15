// SPDX-License-Identifier: AGPL-3.0-only
import type { Project, ProjectRole, TranslationStatus } from './models';

export const PROJECT_ROLES: readonly ProjectRole[] = ['translator', 'reviewer', 'owner'];

export const ROLE_LABELS: Record<ProjectRole, string> = {
  translator: $localize`:@@role.translator:Translator`,
  reviewer: $localize`:@@role.reviewer:Reviewer`,
  owner: $localize`:@@role.owner:Owner`,
};

export const STATUS_LABELS: Record<TranslationStatus, string> = {
  in_progress: $localize`:@@status.inProgress:In progress`,
  in_review: $localize`:@@status.inReview:In review`,
  approved: $localize`:@@status.approved:Approved`,
};

const STATUS_TRANSITIONS: Record<
  TranslationStatus,
  Partial<Record<TranslationStatus, ProjectRole>>
> = {
  in_progress: { in_review: 'translator' },
  in_review: { in_progress: 'reviewer', approved: 'reviewer' },
  approved: { in_review: 'owner' },
};

const EDIT_ROLE_BY_STATUS: Record<TranslationStatus, ProjectRole | null> = {
  in_progress: 'translator',
  in_review: 'reviewer',
  approved: null,
};

export function hasRole(role: ProjectRole | null | undefined, minimum: ProjectRole): boolean {
  return role != null && PROJECT_ROLES.indexOf(role) >= PROJECT_ROLES.indexOf(minimum);
}

export function roleIn(
  project: Project | undefined,
  userId: string | undefined,
): ProjectRole | null {
  return project?.members.find((member) => member.userId === userId)?.role ?? null;
}

export function allowedTransitions(
  status: TranslationStatus,
  role: ProjectRole | null,
): TranslationStatus[] {
  return (Object.entries(STATUS_TRANSITIONS[status]) as [TranslationStatus, ProjectRole][])
    .filter(([, minimum]) => hasRole(role, minimum))
    .map(([next]) => next);
}

export function canEditCues(status: TranslationStatus, role: ProjectRole | null): boolean {
  const minimum = EDIT_ROLE_BY_STATUS[status];
  return minimum !== null && hasRole(role, minimum);
}
