// SPDX-License-Identifier: AGPL-3.0-only
import { cue } from './testing';
import {
  blockText,
  cuesInWindow,
  placeCues,
  rulerLabel,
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
});
