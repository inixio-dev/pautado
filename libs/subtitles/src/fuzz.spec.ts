// SPDX-License-Identifier: MIT
// Property-based tests: fast-check generates many inputs, including hostile
// ones, and shrinks any failure to the smallest input that still fails.
import * as fc from 'fast-check';
import type { Cue } from './cue.js';
import { decodeSubtitleFile } from './decode.js';
import { detectFormat, parseSubtitles } from './format.js';
import { parseSrt, serializeSrt } from './srt.js';
import { formatTimestamp, parseTimestamp } from './timecode.js';
import { parseVtt, serializeVtt } from './vtt.js';

const HUNDRED_HOURS = 100 * 60 * 60 * 1000;

// Uploaded files are untrusted: any text, including lone surrogates and
// control characters, must parse into cues and warnings without throwing.
const anyText = fc.oneof(
  fc.string({ unit: 'binary', maxLength: 2000 }),
  fc
    .array(
      fc.oneof(
        fc.constantFrom(
          'WEBVTT',
          'NOTE',
          '-->',
          ' --> ',
          '00:00:01,000',
          '00:00:02.500',
          '99:59:59,999',
          '1',
          '\n',
          '\r\n',
          '\r',
          '\n\n',
          '﻿',
          ' ',
        ),
        fc.string({ maxLength: 20 }),
      ),
      { maxLength: 200 },
    )
    .map((parts) => parts.join('')),
);

const time = fc.integer({ min: 0, max: HUNDRED_HOURS });

// A line as the serializers keep it: not blank, no trailing whitespace, no
// line break and no arrow, which would read as a timing line.
const textLine = fc
  .string({ minLength: 1, maxLength: 40 })
  .map((s) =>
    s
      .replace(/[\r\n]/g, ' ')
      .replaceAll('-->', '->')
      .trimEnd(),
  )
  .filter((s) => s.trim() !== '');

const cue = fc
  .tuple(
    time,
    fc.integer({ min: 1, max: 60_000 }),
    fc.array(textLine, { minLength: 1, maxLength: 4 }),
  )
  .map(([start, length, lines]): Cue => ({
    start,
    end: start + length,
    text: lines.join('\n'),
  }));

describe('fuzzing the subtitle parsers', () => {
  it('never throws on arbitrary text', async () => {
    await fc.assert(
      fc.property(anyText, (text) => {
        for (const result of [parseSrt(text), parseVtt(text)]) {
          for (const c of result.cues) {
            expect(Number.isInteger(c.start) && c.start >= 0).toBe(true);
            expect(Number.isInteger(c.end) && c.end >= 0).toBe(true);
          }
        }
        const format = detectFormat(text);
        if (format) {
          parseSubtitles(text, format);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('decodes any bytes', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 2000 }), (bytes) => {
        expect(typeof decodeSubtitleFile(bytes).text).toBe('string');
      }),
      { numRuns: 500 },
    );
  });

  it('reads back every timestamp it writes', async () => {
    await fc.assert(
      fc.property(time, fc.constantFrom('srt', 'vtt'), (ms, format) => {
        expect(parseTimestamp(formatTimestamp(ms, format))).toBe(ms);
      }),
    );
  });

  it('reads back the SRT it writes', async () => {
    await fc.assert(
      fc.property(fc.array(cue, { maxLength: 20 }), (cues) => {
        const { cues: parsed, warnings } = parseSrt(serializeSrt(cues));
        expect(warnings).toEqual([]);
        expect(parsed).toEqual(cues);
      }),
    );
  });

  it('reads back the WebVTT it writes, with ids and settings', async () => {
    const id = fc
      .stringMatching(/^[A-Za-z0-9_-]{1,12}$/)
      .filter((s) => !/^(NOTE|STYLE|REGION)$/.test(s));
    const settings = fc
      .array(
        fc.constantFrom('line:0', 'align:start', 'position:10%', 'size:50%'),
        {
          minLength: 1,
          maxLength: 3,
        },
      )
      .map((s) => s.join(' '));
    const vttCue = fc
      .tuple(
        cue,
        fc.option(id, { nil: undefined }),
        fc.option(settings, { nil: undefined }),
      )
      .map(([c, cueId, cueSettings]): Cue => ({
        ...c,
        ...(cueId ? { id: cueId } : {}),
        ...(cueSettings ? { settings: cueSettings } : {}),
      }));

    await fc.assert(
      fc.property(fc.array(vttCue, { maxLength: 20 }), (cues) => {
        const { cues: parsed, warnings } = parseVtt(serializeVtt(cues));
        expect(warnings).toEqual([]);
        expect(parsed).toEqual(cues);
      }),
    );
  });
});
