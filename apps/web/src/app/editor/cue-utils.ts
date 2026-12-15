// SPDX-License-Identifier: AGPL-3.0-only
import {
  charactersPerSecond,
  checkCues,
  visibleText,
  type QcIssue,
  type QcRules,
} from '@pautado/subtitles';
import type { Cue, TranslationStatus } from '../core/models';

export type CueFilter = 'all' | 'untranslated' | 'issues' | 'mine';

export function sortCues(cues: Cue[]): Cue[] {
  return [...cues].sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));
}

export function upsertCue(cues: Cue[], incoming: Cue): Cue[] {
  const index = cues.findIndex((cue) => cue.id === incoming.id);
  if (index === -1) {
    return sortCues([...cues, incoming]);
  }
  if (cues[index].version > incoming.version) {
    return cues;
  }
  const next = [...cues];
  next[index] = incoming;
  return cues[index].start === incoming.start && cues[index].end === incoming.end
    ? next
    : sortCues(next);
}

export function isTranslated(cue: Pick<Cue, 'text'>): boolean {
  return cue.text.trim() !== '';
}

export function issuesByCue(
  cues: Cue[],
  rules: QcRules,
  draft?: { cueId: string; text: string },
): Map<string, QcIssue[]> {
  const issues = checkCues(
    cues.map((cue) => ({
      start: cue.start,
      end: cue.end,
      text: draft?.cueId === cue.id ? draft.text : cue.text,
    })),
    rules,
  );
  const byCue = new Map<string, QcIssue[]>();
  for (const issue of issues) {
    const cue = cues[issue.cue];
    if (issue.code === 'empty' || !cue) {
      continue;
    }
    byCue.set(cue.id, [...(byCue.get(cue.id) ?? []), issue]);
  }
  return byCue;
}

export function filterCues(
  cues: Cue[],
  filter: CueFilter,
  issues: Map<string, QcIssue[]>,
  userId: string | undefined,
): Cue[] {
  switch (filter) {
    case 'untranslated':
      return cues.filter((cue) => !isTranslated(cue));
    case 'issues':
      return cues.filter((cue) => issues.has(cue.id));
    case 'mine':
      return cues.filter((cue) => cue.lastEditedBy?.userId === userId);
    default:
      return cues;
  }
}

export function isLockedByOther(cue: Cue, userId: string | undefined, now: number): boolean {
  return cue.lock !== null && cue.lock.userId !== userId && Date.parse(cue.lock.expiresAt) > now;
}

const seconds = (ms: number) => (ms / 1000).toFixed(2);

export function qcLabel(issue: QcIssue): string {
  const value = issue.value;
  const limit = issue.limit;
  switch (issue.code) {
    case 'max-cps':
      return `${value?.toFixed(1)} CPS (max ${limit})`;
    case 'max-cpl':
      return `${value} characters in a line (max ${limit})`;
    case 'max-lines':
      return `${value} lines (max ${limit})`;
    case 'min-duration':
      return `On screen ${seconds(value ?? 0)} s (min ${seconds(limit ?? 0)} s)`;
    case 'max-duration':
      return `On screen ${seconds(value ?? 0)} s (max ${seconds(limit ?? 0)} s)`;
    case 'min-gap':
      return `${value} ms after the previous one (min ${limit} ms)`;
    case 'overlap':
      return `Overlaps the previous subtitle by ${value} ms`;
    case 'invalid-timing':
      return 'Ends before it starts';
    default:
      return issue.code;
  }
}

export interface DraftStats {
  lines: { length: number; tooLong: boolean }[];
  tooManyLines: boolean;
  cps: number;
  tooFast: boolean;
}

export function draftStats(text: string, start: number, end: number, rules: QcRules): DraftStats {
  const lines = text.split('\n').map((line) => {
    const length = visibleText(line).length;
    return { length, tooLong: length > rules.maxCpl };
  });
  const cps = charactersPerSecond({ start, end, text });
  return {
    lines,
    tooManyLines: lines.filter((line) => line.length > 0).length > rules.maxLines,
    cps: Number.isFinite(cps) ? cps : 0,
    tooFast: cps > rules.maxCps,
  };
}

export function transitionLabel(from: TranslationStatus, to: TranslationStatus): string {
  if (to === 'in_review') {
    return from === 'approved' ? 'Reopen review' : 'Send to review';
  }
  return to === 'approved' ? 'Approve' : 'Send back to translation';
}
