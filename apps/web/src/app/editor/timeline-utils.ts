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
    .replace(/<[^<>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = text.split(' ');
  return parts.length > words ? `${parts.slice(0, words).join(' ')}…` : text;
}

/** The part of a block being dragged or nudged. */
export type Edge = 'start' | 'end' | 'both';

/** Keyboard steps: one frame at 25 fps, and one second with Shift. */
export const NUDGE_MS = 40;
export const BIG_NUDGE_MS = 1_000;
/** Dragging never makes a subtitle shorter than this. */
export const MIN_DRAG_DURATION_MS = 40;

/**
 * Where the edges of the other cues invite an edge to stop: on them, and `minGap` away,
 * so that a subtitle can sit right after its neighbour without breaking the gap rule.
 */
export function snapTargets(
  placed: readonly PlacedCue[],
  cueId: string,
  from: number,
  to: number,
  minGap: number,
): number[] {
  const targets: number[] = [];
  for (const { cue } of cuesInWindow(placed, from, to)) {
    if (cue.id !== cueId) {
      targets.push(cue.start, cue.end, cue.end + minGap, cue.start - minGap);
    }
  }
  return targets.filter((time) => time >= 0);
}

/** The target nearest to `time`, if one is within `reach` milliseconds. */
export function snap(time: number, targets: readonly number[], reach: number): number {
  let best = time;
  let distance = reach;
  for (const target of targets) {
    const away = Math.abs(target - time);
    if (away <= distance) {
      best = target;
      distance = away;
    }
  }
  return best;
}

/**
 * Moves one edge, or the whole cue, by `delta` milliseconds, keeping it inside the file and
 * at least MIN_DRAG_DURATION_MS long. With `targets`, the moved edge stops on the nearest one
 * within `reach`; moving the whole cue, whichever edge is nearer to a target wins.
 */
export function retime(
  timing: { start: number; end: number },
  edge: Edge,
  delta: number,
  length: number,
  targets: readonly number[] = [],
  reach = 0,
): { start: number; end: number } {
  const duration = timing.end - timing.start;
  if (edge === 'start') {
    const start = snap(timing.start + delta, targets, reach);
    return {
      start: Math.round(Math.max(0, Math.min(start, timing.end - MIN_DRAG_DURATION_MS))),
      end: timing.end,
    };
  }
  if (edge === 'end') {
    const end = snap(timing.end + delta, targets, reach);
    return {
      start: timing.start,
      end: Math.round(Math.min(length, Math.max(end, timing.start + MIN_DRAG_DURATION_MS))),
    };
  }
  let start = timing.start + delta;
  const byStart = snap(start, targets, reach) - start;
  const byEnd = snap(start + duration, targets, reach) - (start + duration);
  const shift =
    byStart !== 0 && (byEnd === 0 || Math.abs(byStart) <= Math.abs(byEnd)) ? byStart : byEnd;
  start = Math.round(Math.max(0, Math.min(start + shift, length - duration)));
  return { start, end: start + duration };
}
