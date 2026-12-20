// SPDX-License-Identifier: MIT
import { decodeSubtitleFile } from './decode.js';
import { detectFormat, parseSubtitles, serializeSubtitles } from './format.js';
import { checkCues, visibleText } from './qc.js';
import { parseSrt, serializeSrt } from './srt.js';
import { parseVtt, serializeVtt } from './vtt.js';

const SRT = '1\n00:00:01,000 --> 00:00:02,000\nÁngel\n';

describe('decodeSubtitleFile', () => {
  it('reads UTF-16 little endian files with their byte order mark', () => {
    const bytes = Uint8Array.from([0xff, 0xfe, ...Buffer.from(SRT, 'utf16le')]);
    expect(decodeSubtitleFile(bytes)).toEqual({
      text: SRT,
      encoding: 'utf-16le',
    });
  });

  it('reads UTF-16 big endian files with their byte order mark', () => {
    const le = Buffer.from(SRT, 'utf16le');
    const be = Buffer.from(le).swap16();
    const bytes = Uint8Array.from([0xfe, 0xff, ...be]);
    expect(decodeSubtitleFile(bytes)).toEqual({
      text: SRT,
      encoding: 'utf-16be',
    });
  });

  it('reads UTF-8 without a byte order mark', () => {
    expect(decodeSubtitleFile(Buffer.from(SRT, 'utf8'))).toEqual({
      text: SRT,
      encoding: 'utf-8',
    });
  });

  it('reads characters only Windows-1252 has, such as curly quotes and the euro sign', () => {
    const bytes = Uint8Array.from([0x93, 0x48, 0x69, 0x94, 0x20, 0x80]);
    expect(decodeSubtitleFile(bytes)).toEqual({
      text: '“Hi” €',
      encoding: 'windows-1252',
    });
  });

  it('handles an empty file', () => {
    expect(decodeSubtitleFile(new Uint8Array())).toEqual({
      text: '',
      encoding: 'utf-8',
    });
  });
});

describe('format helpers', () => {
  it('parse and serialize the format they are given', () => {
    const cues = parseSubtitles(SRT, 'srt').cues;
    expect(serializeSubtitles(cues, 'vtt')).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nÁngel\n',
    );
    expect(serializeSubtitles(cues, 'srt')).toBe(SRT);
    expect(
      parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000\nÁngel\n', 'vtt').cues,
    ).toEqual(cues);
  });

  it('detects SRT written with dots, and WebVTT with a header comment', () => {
    expect(detectFormat('1\n00:00:01.000 --> 00:00:02.000\nA')).toBe('srt');
    expect(detectFormat('WEBVTT Kind: captions\n')).toBe('vtt');
    expect(detectFormat('WEBVTTX\n')).toBeNull();
    expect(detectFormat('')).toBeNull();
  });
});

describe('SRT edge cases', () => {
  it('warns about text before the timing line, but keeps the cue', () => {
    const { cues, warnings } = parseSrt(
      'Subtitle one\n00:00:01,000 --> 00:00:02,000\nA\n',
    );
    expect(cues).toEqual([{ start: 1000, end: 2000, text: 'A' }]);
    expect(warnings).toEqual([
      { line: 1, message: expect.stringMatching(/before the timing/) },
    ]);
  });

  it('keeps a cue that has timing but no text', () => {
    expect(parseSrt('1\n00:00:01,000 --> 00:00:02,000\n').cues).toEqual([
      { start: 1000, end: 2000, text: '' },
    ]);
  });

  it('writes an empty file for no cues', () => {
    expect(serializeSrt([])).toBe('');
    expect(serializeSrt([{ start: 0, end: 1, text: ' ' }])).toBe('');
  });

  it('refuses to write impossible times', () => {
    expect(() => serializeSrt([{ start: -1, end: 1000, text: 'A' }])).toThrow(
      RangeError,
    );
  });

  it('reads hours above 99', () => {
    expect(
      parseSrt('1\n100:00:00,000 --> 100:00:01,000\nA\n').cues[0].start,
    ).toBe(360_000_000);
  });
});

describe('WebVTT edge cases', () => {
  it('skips blocks with a broken timing line, and blocks without one', () => {
    const { cues, warnings } = parseVtt(
      'WEBVTT\n\nid\n00:01.000 --> nonsense\nA\n\njust some text\nmore text\n\n00:03.000 --> 00:04.000\nB\n',
    );
    expect(cues.map((c) => c.text)).toEqual(['B']);
    expect(warnings).toHaveLength(2);
  });

  it('warns about cues that end before they start', () => {
    const { warnings } = parseVtt('WEBVTT\n\n00:05.000 --> 00:04.000\nA\n');
    expect(warnings[0].message).toMatch(/not after/);
  });

  it('writes only the header for no cues, and can keep empty cues', () => {
    expect(serializeVtt([])).toBe('WEBVTT\n');
    expect(
      serializeVtt([{ start: 0, end: 1000, text: '' }], {
        emptyCues: 'keep',
        lineEnding: '\r\n',
      }),
    ).toBe('WEBVTT\r\n\r\n00:00:00.000 --> 00:00:01.000\r\n');
  });
});

describe('QC edge cases', () => {
  it('ignores ASS-style override tags when counting', () => {
    expect(visibleText('{\\an8}<b>Top</b>')).toBe('Top');
  });

  it('keeps stray brackets and strips the tag that follows them', () => {
    expect(visibleText('a < b <i>c</i>')).toBe('a < b c');
    expect(visibleText('{x {\\an8}y')).toBe('{x y');
  });

  it('strips text full of unclosed brackets in linear time', () => {
    const text = '<'.repeat(200_000) + '{\\'.repeat(100_000);
    const started = performance.now();
    expect(visibleText(text)).toBe(text);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('flags cues that stay too long on screen', () => {
    const issues = checkCues([{ start: 0, end: 8000, text: 'Long' }]);
    expect(issues).toEqual([
      {
        cue: 0,
        code: 'max-duration',
        severity: 'warning',
        value: 8000,
        limit: 7000,
      },
    ]);
  });

  it('returns nothing for no cues', () => {
    expect(checkCues([])).toEqual([]);
  });
});
