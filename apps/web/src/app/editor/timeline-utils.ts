// SPDX-License-Identifier: AGPL-3.0-only
import type { Cue } from '../core/models';

/** A cue placed on the timeline: overlapping cues go to lower lanes. */
export interface PlacedCue {
  cue: Cue;
  lane: number;
}

/** How much time fits in the visible width, from the whole file down to a few seconds. */
export const ZOOM_WINDOWS_MS = [10 * 60_000, 5 * 60_000, 60_000, 30_000, 10_000, 5_000];

/** Room for whole cues and some silence after the last one. */
export function timelineLength(cues: readonly Cue[]): number {
  const last = cues.reduce((end, cue) => Math.max(end, cue.end), 0);
  return Math.max(5_000, Math.ceil((last + 2_000) / 1_000) * 1_000);
}

/**
 * Gives each cue the first lane where it does not overlap the cue before it.
 * Expects the cues sorted by start, as the editor keeps them.
 */
export function placeCues(cues: readonly Cue[]): PlacedCue[] {
  const laneEnds: number[] = [];
  return cues.map((cue) => {
    let lane = laneEnds.findIndex((end) => end <= cue.start);
    if (lane === -1) {
      lane = laneEnds.length;
    }
    laneEnds[lane] = cue.end;
    return { cue, lane };
  });
}

/**
 * The placed cues that show between `from` and `to`, in milliseconds. Finds the first one
 * by binary search, so that files with thousands of cues only draw what is on screen.
 */
export function cuesInWindow(placed: readonly PlacedCue[], from: number, to: number): PlacedCue[] {
  const longest = placed.reduce((max, { cue }) => Math.max(max, cue.end - cue.start), 0);
  const earliest = from - longest;
  let low = 0;
  let high = placed.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (placed[middle].cue.start < earliest) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  const shown: PlacedCue[] = [];
  for (let index = low; index < placed.length && placed[index].cue.start < to; index++) {
    if (placed[index].cue.end > from) {
      shown.push(placed[index]);
    }
  }
  return shown;
}

const TICK_STEPS_MS = [
  100, 250, 500, 1_000, 2_000, 5_000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000,
  900_000, 1_800_000, 3_600_000,
];

/** The space between ruler marks that gives about `wanted` marks across `windowMs`. */
export function tickStep(windowMs: number, wanted = 10): number {
  return TICK_STEPS_MS.find((step) => windowMs / step <= wanted) ?? TICK_STEPS_MS.at(-1)!;
}

/** The ruler marks between `from` and `to`, every `step` milliseconds. */
export function ticks(from: number, to: number, step: number): number[] {
  const marks: number[] = [];
  for (let time = Math.max(0, Math.ceil(from / step) * step); time <= to; time += step) {
    marks.push(time);
  }
  return marks;
}

/** A short time for the ruler: 1:05, 1:05.5 or 1:02:03. */
export function rulerLabel(ms: number): string {
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1_000);
  const tenths = Math.floor((ms % 1_000) / 100);
  const clock = hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`;
  return ms % 1_000 ? `${clock}.${tenths}` : clock;
}

/** The first words of the translation, or of the original while it is not translated. */
export function blockText(cue: Pick<Cue, 'text' | 'source'>, words = 6): string {
  const text = (cue.text.trim() || cue.source)
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = text.split(' ');
  return parts.length > words ? `${parts.slice(0, words).join(' ')}…` : text;
}
