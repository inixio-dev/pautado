// SPDX-License-Identifier: MIT
import { detectFormat } from './format.js';
import { parseSrt } from './srt.js';
import { parseVtt, serializeVtt } from './vtt.js';

const VTT = `WEBVTT - Episode 1

STYLE
::cue { color: yellow }

NOTE translator: check this joke

intro
00:01.000 --> 00:03.500 line:0 align:start
Hello
there

00:00:04.000 --> 00:00:05.000
<i>Bye</i>
`;

describe('parseVtt', () => {
  it('reads cues, identifiers and settings, and skips STYLE and NOTE blocks', () => {
    const { cues, warnings } = parseVtt(VTT);
    expect(warnings).toEqual([]);
    expect(cues).toEqual([
      {
        id: 'intro',
        start: 1000,
        end: 3500,
        settings: 'line:0 align:start',
        text: 'Hello\nthere',
      },
      { start: 4000, end: 5000, text: '<i>Bye</i>' },
    ]);
  });

  it('warns when the header is missing', () => {
    const { cues, warnings } = parseVtt('00:01.000 --> 00:02.000\nA\n');
    expect(cues).toHaveLength(1);
    expect(warnings[0].message).toMatch(/WEBVTT/);
  });
});

describe('serializeVtt', () => {
  it('round-trips the cues', () => {
    const { cues } = parseVtt(VTT);
    expect(parseVtt(serializeVtt(cues)).cues).toEqual(cues);
  });

  it('converts SRT cues to WebVTT', () => {
    const { cues } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nA\n');
    expect(serializeVtt(cues)).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nA\n',
    );
  });
});

describe('detectFormat', () => {
  it('tells SRT from WebVTT', () => {
    expect(detectFormat(VTT)).toBe('vtt');
    expect(detectFormat('\uFEFF1\n00:00:01,000 --> 00:00:02,000\nA')).toBe(
      'srt',
    );
    expect(detectFormat('hello')).toBeNull();
  });
});
