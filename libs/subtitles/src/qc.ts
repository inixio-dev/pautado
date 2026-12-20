// SPDX-License-Identifier: MIT
import type { Cue } from './cue.js';

export interface QcRules {
  maxCps: number;
  maxCpl: number;
  maxLines: number;
  minDurationMs: number;
  maxDurationMs: number;
  minGapMs: number;
}

export const DEFAULT_QC_RULES: QcRules = {
  maxCps: 17,
  maxCpl: 42,
  maxLines: 2,
  minDurationMs: 833,
  maxDurationMs: 7000,
  minGapMs: 83,
};

export type QcIssueCode =
  | 'empty'
  | 'invalid-timing'
  | 'overlap'
  | 'max-cps'
  | 'max-cpl'
  | 'max-lines'
  | 'min-duration'
  | 'max-duration'
  | 'min-gap';

export interface QcIssue {
  cue: number;
  code: QcIssueCode;
  severity: 'error' | 'warning';
  value?: number;
  limit?: number;
}

export function visibleText(text: string): string {
  let sanitized = text;
  let previous: string;
  do {
    previous = sanitized;
    sanitized = sanitized.replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '');
  } while (sanitized !== previous);
  return sanitized;
}

export function charactersPerSecond(cue: Cue): number {
  const characters = visibleText(cue.text).replace(/\n/g, '').length;
  const seconds = (cue.end - cue.start) / 1000;
  return seconds > 0 ? characters / seconds : Infinity;
}

export function checkCues(
  cues: Cue[],
  rules: Partial<QcRules> = {},
): QcIssue[] {
  const r: QcRules = { ...DEFAULT_QC_RULES, ...rules };
  const issues: QcIssue[] = [];

  cues.forEach((cue, i) => {
    const duration = cue.end - cue.start;
    const lines = visibleText(cue.text)
      .split('\n')
      .filter((line) => line.trim() !== '');

    if (duration <= 0) {
      issues.push({
        cue: i,
        code: 'invalid-timing',
        severity: 'error',
        value: duration,
      });
    } else {
      if (duration < r.minDurationMs) {
        issues.push({
          cue: i,
          code: 'min-duration',
          severity: 'warning',
          value: duration,
          limit: r.minDurationMs,
        });
      }
      if (duration > r.maxDurationMs) {
        issues.push({
          cue: i,
          code: 'max-duration',
          severity: 'warning',
          value: duration,
          limit: r.maxDurationMs,
        });
      }
    }

    if (lines.length === 0) {
      issues.push({ cue: i, code: 'empty', severity: 'warning' });
      return;
    }
    if (lines.length > r.maxLines) {
      issues.push({
        cue: i,
        code: 'max-lines',
        severity: 'warning',
        value: lines.length,
        limit: r.maxLines,
      });
    }
    const longest = Math.max(...lines.map((line) => line.length));
    if (longest > r.maxCpl) {
      issues.push({
        cue: i,
        code: 'max-cpl',
        severity: 'warning',
        value: longest,
        limit: r.maxCpl,
      });
    }
    if (duration > 0) {
      const cps = charactersPerSecond(cue);
      if (cps > r.maxCps) {
        issues.push({
          cue: i,
          code: 'max-cps',
          severity: 'warning',
          value: round(cps),
          limit: r.maxCps,
        });
      }
    }
  });

  const order = cues
    .map((_, i) => i)
    .sort((a, b) => cues[a].start - cues[b].start);
  for (let k = 1; k < order.length; k++) {
    const previous = cues[order[k - 1]];
    const i = order[k];
    const gap = cues[i].start - previous.end;
    if (gap < 0) {
      issues.push({ cue: i, code: 'overlap', severity: 'error', value: -gap });
    } else if (gap < r.minGapMs) {
      issues.push({
        cue: i,
        code: 'min-gap',
        severity: 'warning',
        value: gap,
        limit: r.minGapMs,
      });
    }
  }

  return issues;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
