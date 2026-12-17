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

/** Cues whose original or translation contains the query, ignoring case and accents. */
export function searchCues(cues: Cue[], query: string, keep?: string): Cue[] {
  const wanted = foldText(query.trim());
  if (!wanted) {
    return cues;
  }
  return cues.filter(
    (cue) =>
      cue.id === keep ||
      foldText(cue.source).includes(wanted) ||
      foldText(cue.text).includes(wanted),
  );
}

function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLocaleLowerCase();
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
      return $localize`:@@qc.maxCps:${value?.toFixed(1)}:value: CPS (max ${limit}:limit:)`;
    case 'max-cpl':
      return $localize`:@@qc.maxCpl:${value}:value: characters in a line (max ${limit}:limit:)`;
    case 'max-lines':
      return $localize`:@@qc.maxLines:${value}:value: lines (max ${limit}:limit:)`;
    case 'min-duration':
      return $localize`:@@qc.minDuration:On screen ${seconds(value ?? 0)}:value: s (min ${seconds(limit ?? 0)}:limit: s)`;
    case 'max-duration':
      return $localize`:@@qc.maxDuration:On screen ${seconds(value ?? 0)}:value: s (max ${seconds(limit ?? 0)}:limit: s)`;
    case 'min-gap':
      return $localize`:@@qc.minGap:${value}:value: ms after the previous one (min ${limit}:limit: ms)`;
    case 'overlap':
      return $localize`:@@qc.overlap:Overlaps the previous subtitle by ${value}:value: ms`;
    case 'invalid-timing':
      return $localize`:@@qc.invalidTiming:Ends before it starts`;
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
    return from === 'approved'
      ? $localize`:@@transition.reopen:Reopen review`
      : $localize`:@@transition.toReview:Send to review`;
  }
  return to === 'approved'
    ? $localize`:@@transition.approve:Approve`
    : $localize`:@@transition.backToTranslation:Send back to translation`;
}

/**
 * The subtitle on screen at `ms`, from cues sorted by start. When subtitles overlap, the
 * one that started last wins, as it would be drawn on top. `longest`, the longest
 * duration among the cues, stops the search early, so that it stays fast during playback.
 */
export function cueAt(cues: readonly Cue[], ms: number, longest = Infinity): Cue | undefined {
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cues[middle].start <= ms) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  // Cues starting before `ms` are cues[0..low); a long one may still be showing.
  for (let index = low - 1; index >= 0 && cues[index].start > ms - longest; index--) {
    if (cues[index].end > ms) {
      return cues[index];
    }
  }
  return undefined;
}
