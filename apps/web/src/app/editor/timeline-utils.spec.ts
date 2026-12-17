// SPDX-License-Identifier: AGPL-3.0-only
import { cue } from './testing';
import {
  MIN_DRAG_DURATION_MS,
  blockText,
  cuesInWindow,
  placeCues,
  retime,
  rulerLabel,
  snap,
  snapTargets,
  tickStep,
  ticks,
  timelineLength,
} from './timeline-utils';

describe('timeline utils', () => {
  it('makes room for the last cue and some silence after it', () => {
    expect(timelineLength([])).toBe(5_000);
    expect(timelineLength([cue('a', 0, 61_250)])).toBe(64_000);
  });

  it('puts overlapping cues in their own lane and reuses free lanes', () => {
    const placed = placeCues([
      cue('a', 0, 2_000),
      cue('b', 1_500, 3_000),
      cue('c', 2_000, 2_500),
      cue('d', 2_200, 4_000),
      cue('e', 5_000, 6_000),
    ]);
    expect(placed.map(({ cue, lane }) => `${cue.id}${lane}`)).toEqual([
      'a0',
      'b1',
      'c0',
      'd2',
      'e0',
    ]);
  });

  it('only returns the cues that show in the window, long ones included', () => {
    const placed = placeCues([
      cue('long', 0, 20_000),
      ...Array.from({ length: 1_000 }, (_, i) =>
        cue(`c${i}`, 1_000 + i * 1_000, 1_800 + i * 1_000),
      ),
    ]);
    const ids = cuesInWindow(placed, 10_000, 12_000).map(({ cue }) => cue.id);
    expect(ids).toEqual(['long', 'c9', 'c10']);
    expect(cuesInWindow(placed, 2_000_000, 2_010_000)).toEqual([]);
  });

  it('spaces the ruler marks to the zoom', () => {
    expect(tickStep(5_000)).toBe(500);
    expect(tickStep(60_000)).toBe(10_000);
    expect(tickStep(3_600_000)).toBe(600_000);
    expect(ticks(1_200, 4_000, 1_000)).toEqual([2_000, 3_000, 4_000]);
  });

  it('writes short ruler times', () => {
    expect(rulerLabel(65_000)).toBe('1:05');
    expect(rulerLabel(65_500)).toBe('1:05.5');
    expect(rulerLabel(3_723_000)).toBe('1:02:03');
  });

  it('labels a block with the first words of the translation or the original', () => {
    expect(blockText({ text: '', source: 'Where are\nwe going?' })).toBe('Where are we going?');
    expect(blockText({ text: '<i>Uno dos tres cuatro</i>', source: 'x' }, 3)).toBe('Uno dos tres…');
  });

  describe('retiming', () => {
    const timing = { start: 2_000, end: 4_000 };

    it('moves one edge or the whole subtitle', () => {
      expect(retime(timing, 'start', -500, 10_000)).toEqual({ start: 1_500, end: 4_000 });
      expect(retime(timing, 'end', 250, 10_000)).toEqual({ start: 2_000, end: 4_250 });
      expect(retime(timing, 'both', 1_000, 10_000)).toEqual({ start: 3_000, end: 5_000 });
    });

    it('stays inside the file and never ends before it starts', () => {
      expect(retime(timing, 'start', -5_000, 10_000)).toEqual({ start: 0, end: 4_000 });
      expect(retime(timing, 'start', 5_000, 10_000)).toEqual({
        start: 4_000 - MIN_DRAG_DURATION_MS,
        end: 4_000,
      });
      expect(retime(timing, 'end', -5_000, 10_000).end).toBe(2_000 + MIN_DRAG_DURATION_MS);
      expect(retime(timing, 'both', 20_000, 10_000)).toEqual({ start: 8_000, end: 10_000 });
      expect(retime(timing, 'both', -20_000, 10_000)).toEqual({ start: 0, end: 2_000 });
    });

    it('stops on the edges of the neighbours, and the minimum gap after them', () => {
      const placed = placeCues([
        cue('a', 0, 1_000),
        cue('me', 2_000, 4_000),
        cue('b', 5_000, 6_000),
      ]);
      const targets = snapTargets(placed, 'me', 0, 10_000, 83);
      expect(targets).toEqual(expect.arrayContaining([1_000, 1_083, 5_000, 4_917]));
      expect(targets).not.toContain(2_000);
      expect(snap(1_100, targets, 50)).toBe(1_083);
      expect(snap(1_300, targets, 50)).toBe(1_300);
      expect(retime(timing, 'start', -890, 10_000, targets, 50)).toEqual({
        start: 1_083,
        end: 4_000,
      });
      // Moving the whole subtitle, the edge nearer to a target wins.
      expect(retime(timing, 'both', 900, 10_000, targets, 50)).toEqual({
        start: 2_917,
        end: 4_917,
      });
    });
  });
});
