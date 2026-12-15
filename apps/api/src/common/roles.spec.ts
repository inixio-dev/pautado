// SPDX-License-Identifier: AGPL-3.0-only
import {
  EDIT_ROLE_BY_STATUS,
  hasRole,
  PROJECT_ROLES,
  STATUS_TRANSITIONS,
  TRANSLATION_STATUSES,
} from './roles.js';
import type { ProjectRole, TranslationStatus } from './roles.js';

describe('hasRole', () => {
  it('orders roles translator < reviewer < owner', () => {
    const table = PROJECT_ROLES.map((role) =>
      PROJECT_ROLES.map((required) => hasRole(role, required)),
    );
    expect(table).toEqual([
      [true, false, false],
      [true, true, false],
      [true, true, true],
    ]);
  });
});

describe('workflow rules', () => {
  const transitions = Object.fromEntries(
    TRANSLATION_STATUSES.map((from) => [
      from,
      Object.fromEntries(
        TRANSLATION_STATUSES.filter((to) => to !== from).map((to) => [
          to,
          STATUS_TRANSITIONS[from][to] ?? '-',
        ]),
      ),
    ]),
  ) as Record<TranslationStatus, Record<string, ProjectRole | '-'>>;

  it('lets anyone send work to review, reviewers decide, and owners reopen', () => {
    expect(transitions).toEqual({
      in_progress: { in_review: 'translator', approved: '-' },
      in_review: { in_progress: 'reviewer', approved: 'reviewer' },
      approved: { in_progress: '-', in_review: 'owner' },
    });
  });

  it('narrows who can edit as the work advances, and freezes approved work', () => {
    expect(EDIT_ROLE_BY_STATUS).toEqual({
      in_progress: 'translator',
      in_review: 'reviewer',
      approved: null,
    });
  });
});
