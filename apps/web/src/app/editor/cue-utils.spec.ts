// SPDX-License-Identifier: AGPL-3.0-only
import { DEFAULT_QC_RULES, type QcIssue } from '@pautado/subtitles';
import {
  cueAt,
  draftStats,
  filterCues,
  isLockedByOther,
  isTranslated,
  issuesByCue,
  qcLabel,
  searchCues,
  sortCues,
  transitionLabel,
  upsertCue,
} from './cue-utils';
import { cue } from './testing';

describe('cue list', () => {
  it('sorts by start, then end, then id', () => {
    const sorted = sortCues([cue('b', 1000, 2000), cue('a', 1000, 2000), cue('c', 0, 500)]);
    expect(sorted.map((c) => c.id)).toEqual(['c', 'a', 'b']);
  });

  it('adds new cues in time order', () => {
    const cues = [cue('a', 0, 1000), cue('c', 4000, 5000)];
    expect(upsertCue(cues, cue('b', 2000, 3000)).map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('replaces a cue with the same or a newer version', () => {
    const cues = [cue('a', 0, 1000, { version: 2 })];
    expect(upsertCue(cues, cue('a', 0, 1000, { version: 2, text: 'locked' }))[0].text).toBe(
      'locked',
    );
    expect(upsertCue(cues, cue('a', 0, 1000, { version: 3, text: 'new' }))[0].text).toBe('new');
  });

  it('ignores an event older than what it already has', () => {
    const cues = [cue('a', 0, 1000, { version: 3, text: 'latest' })];
    expect(upsertCue(cues, cue('a', 0, 1000, { version: 2, text: 'stale' }))).toBe(cues);
  });

  it('re-sorts when a cue moves in time', () => {
    const cues = [cue('a', 0, 1000), cue('b', 2000, 3000)];
    expect(upsertCue(cues, cue('a', 5000, 6000, { version: 2 })).map((c) => c.id)).toEqual([
      'b',
      'a',
    ]);
  });

  it('treats whitespace as untranslated', () => {
    expect(isTranslated({ text: ' \n ' })).toBe(false);
    expect(isTranslated({ text: 'Hola' })).toBe(true);
  });
});

describe('quality checks', () => {
  const rules = { ...DEFAULT_QC_RULES, maxCpl: 10 };

  it('reports issues by cue and leaves untranslated cues out', () => {
    const cues = [cue('a', 0, 2000), cue('b', 2500, 4500, { text: 'This line is too long' })];
    const issues = issuesByCue(cues, rules);
    expect(issues.has('a')).toBe(false);
    expect(issues.get('b')?.map((i) => i.code)).toEqual(['max-cpl']);
  });

  it('checks the draft instead of the saved text', () => {
    const cues = [cue('a', 0, 2000, { text: 'Short' })];
    expect(issuesByCue(cues, rules).size).toBe(0);
    expect(issuesByCue(cues, rules, { cueId: 'a', text: 'A much longer draft' }).has('a')).toBe(
      true,
    );
  });

  it.each<[Partial<QcIssue>, string]>([
    [{ code: 'max-cps', value: 21.456, limit: 17 }, '21.5 CPS (max 17)'],
    [{ code: 'max-cpl', value: 50, limit: 42 }, '50 characters in a line (max 42)'],
    [{ code: 'max-lines', value: 3, limit: 2 }, '3 lines (max 2)'],
    [{ code: 'min-duration', value: 800, limit: 833 }, 'On screen 0.80 s (min 0.83 s)'],
    [{ code: 'max-duration', value: 8000, limit: 7000 }, 'On screen 8.00 s (max 7.00 s)'],
    [{ code: 'min-gap', value: 40, limit: 83 }, '40 ms after the previous one (min 83 ms)'],
    [{ code: 'overlap', value: 120 }, 'Overlaps the previous subtitle by 120 ms'],
    [{ code: 'invalid-timing', value: -5 }, 'Ends before it starts'],
    [{ code: 'empty' }, 'empty'],
  ])('labels %j', (issue, label) => {
    expect(qcLabel({ cue: 0, severity: 'warning', ...issue } as QcIssue)).toBe(label);
  });

  it('measures each line and the reading speed of a draft', () => {
    const stats = draftStats('<i>Hola</i>, amigo\nqué tal estás hoy\n\n', 0, 1000, {
      ...DEFAULT_QC_RULES,
      maxCpl: 15,
      maxCps: 20,
      maxLines: 2,
    });
    expect(stats.lines.map((line) => line.length)).toEqual([11, 17, 0, 0]);
    expect(stats.lines.map((line) => line.tooLong)).toEqual([false, true, false, false]);
    expect(stats.tooManyLines).toBe(false);
    expect(stats.cps).toBe(28);
    expect(stats.tooFast).toBe(true);
  });

  it('reports zero speed for a cue without duration', () => {
    expect(draftStats('Hola', 1000, 1000, DEFAULT_QC_RULES).cps).toBe(0);
  });
});

describe('filters and locks', () => {
  const cues = [
    cue('a', 0, 1000, { text: 'Hola', lastEditedBy: { userId: 'me', name: 'Me' } }),
    cue('b', 1000, 2000),
    cue('c', 2000, 3000, { text: 'Adiós', lastEditedBy: { userId: 'other', name: 'Ana' } }),
  ];
  const issues = new Map([['c', []]]);

  it.each([
    ['all', ['a', 'b', 'c']],
    ['untranslated', ['b']],
    ['issues', ['c']],
    ['mine', ['a']],
  ] as const)('%s', (filter, ids) => {
    expect(filterCues(cues, filter, issues, 'me').map((c) => c.id)).toEqual(ids);
  });

  it.each([
    ['', ['a', 'b', 'c']],
    ['  ', ['a', 'b', 'c']],
    ['hola', ['a']],
    ['ADIOS', ['c']],
    ['source b', ['b']],
    ['nothing', []],
  ] as const)('searches for "%s" in the original and the translation', (query, ids) => {
    expect(searchCues(cues, query).map((c) => c.id)).toEqual(ids);
  });

  it('keeps the subtitle being edited in a search', () => {
    expect(searchCues(cues, 'hola', 'b').map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('knows when someone else holds an unexpired lock', () => {
    const lock = (userId: string, expiresAt: string) => ({ userId, name: 'X', expiresAt });
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(isLockedByOther(cue('a', 0, 1), 'me', now)).toBe(false);
    expect(
      isLockedByOther(cue('a', 0, 1, { lock: lock('ana', '2026-01-01T00:01:00Z') }), 'me', now),
    ).toBe(true);
    expect(
      isLockedByOther(cue('a', 0, 1, { lock: lock('me', '2026-01-01T00:01:00Z') }), 'me', now),
    ).toBe(false);
    expect(
      isLockedByOther(cue('a', 0, 1, { lock: lock('ana', '2025-12-31T23:59:00Z') }), 'me', now),
    ).toBe(false);
  });

  it('labels status changes', () => {
    expect(transitionLabel('in_progress', 'in_review')).toBe('Send to review');
    expect(transitionLabel('approved', 'in_review')).toBe('Reopen review');
    expect(transitionLabel('in_review', 'approved')).toBe('Approve');
    expect(transitionLabel('in_review', 'in_progress')).toBe('Send back to translation');
  });
});

describe('cue at a time', () => {
  const cues = [
    cue('a', 1000, 3000),
    cue('b', 2500, 4000),
    cue('long', 5000, 20000),
    cue('c', 6000, 7000),
  ];

  it('finds the subtitle on screen, the later one when they overlap', () => {
    expect(cueAt(cues, 500)).toBeUndefined();
    expect(cueAt(cues, 1000)?.id).toBe('a');
    expect(cueAt(cues, 2600)?.id).toBe('b');
    expect(cueAt(cues, 4000)).toBeUndefined();
    expect(cueAt(cues, 6500)?.id).toBe('c');
    expect(cueAt(cues, 8000, 15000)?.id).toBe('long');
  });

  it('stops looking back past the longest subtitle', () => {
    expect(cueAt(cues, 8000, 1000)).toBeUndefined();
  });
});
