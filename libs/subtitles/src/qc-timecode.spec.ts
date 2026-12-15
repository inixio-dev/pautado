// SPDX-License-Identifier: MIT
import { checkCues, charactersPerSecond } from './qc.js';
import { formatTimestamp, parseTimestamp } from './timecode.js';

describe('timecodes', () => {
  it('formats without floating point drift', () => {
    expect(formatTimestamp(59999, 'srt')).toBe('00:00:59,999');
    expect(formatTimestamp(3600000 + 61001, 'vtt')).toBe('01:01:01.001');
  });

  it('rejects impossible times', () => {
    expect(parseTimestamp('00:61:00,000')).toBeNull();
    expect(parseTimestamp('nope')).toBeNull();
    expect(() => formatTimestamp(1.5, 'srt')).toThrow(RangeError);
  });

  it('reads short fractions as tenths and hundredths', () => {
    expect(parseTimestamp('00:00:01,5')).toBe(1500);
    expect(parseTimestamp('00:00:01,05')).toBe(1050);
  });
});

describe('checkCues', () => {
  it('passes a well-formed subtitle', () => {
    expect(
      checkCues([{ start: 0, end: 2000, text: 'Hola.\n- ¿Qué tal?' }]),
    ).toEqual([]);
  });

  it('counts only visible characters for CPS', () => {
    expect(
      charactersPerSecond({ start: 0, end: 1000, text: '<i>abc</i>\nde' }),
    ).toBe(5);
  });

  it('flags reading speed, line length, line count and duration', () => {
    const codes = checkCues([
      { start: 0, end: 500, text: 'a'.repeat(43) + '\nb\nc' },
    ]).map((i) => i.code);
    expect(codes).toEqual(['min-duration', 'max-lines', 'max-cpl', 'max-cps']);
  });

  it('flags overlaps and short gaps whatever the array order', () => {
    const issues = checkCues([
      { start: 5000, end: 6000, text: 'C' },
      { start: 0, end: 2000, text: 'A' },
      { start: 1900, end: 4950, text: 'B' },
    ]);
    expect(issues).toEqual([
      expect.objectContaining({
        cue: 2,
        code: 'overlap',
        severity: 'error',
        value: 100,
      }),
      expect.objectContaining({ cue: 0, code: 'min-gap', value: 50 }),
    ]);
  });

  it('uses the project rules when given', () => {
    const cue = { start: 0, end: 1000, text: 'a'.repeat(20) };
    expect(checkCues([cue])).toHaveLength(1);
    expect(checkCues([cue], { maxCps: 25 })).toEqual([]);
  });

  it('reports empty cues and impossible timings', () => {
    const codes = checkCues([{ start: 1000, end: 1000, text: ' ' }]).map(
      (i) => i.code,
    );
    expect(codes).toEqual(['invalid-timing', 'empty']);
  });
});
