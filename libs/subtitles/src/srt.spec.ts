// SPDX-License-Identifier: MIT
import { decodeSubtitleFile } from './decode.js';
import { parseSrt, serializeSrt } from './srt.js';

describe('parseSrt', () => {
  it('reads cues with integer millisecond times', () => {
    const { cues, warnings } = parseSrt(
      '1\n00:00:01,000 --> 00:00:03,500\nHello\n\n2\n01:02:03,004 --> 01:02:05,000\nBye\n',
    );
    expect(warnings).toEqual([]);
    expect(cues).toEqual([
      { start: 1000, end: 3500, text: 'Hello' },
      { start: 3723004, end: 3725000, text: 'Bye' },
    ]);
  });

  it('keeps every line of a cue, including three or more', () => {
    const { cues } = parseSrt(
      '1\n00:00:01,000 --> 00:00:02,000\nOne\nTwo\nThree\n',
    );
    expect(cues[0].text).toBe('One\nTwo\nThree');
  });

  it('keeps inline markup as is', () => {
    const { cues } = parseSrt(
      '1\n00:00:01,000 --> 00:00:02,000\n<i>Whispering</i>\n- Yes.\n',
    );
    expect(cues[0].text).toBe('<i>Whispering</i>\n- Yes.');
  });

  it('handles CRLF, extra blank lines and missing numbers', () => {
    const { cues, warnings } = parseSrt(
      '\r\n\r\n1\r\n00:00:01,000 --> 00:00:02,000\r\nA\r\n\r\n\r\n\r\n00:00:03,000 --> 00:00:04,000\r\nB\r\n',
    );
    expect(warnings).toEqual([]);
    expect(cues.map((c) => c.text)).toEqual(['A', 'B']);
  });

  it('accepts a dot as decimal separator and coordinates after the end time', () => {
    const { cues } = parseSrt(
      '1\n00:00:01.5 --> 00:00:02.250 X1:10 X2:20 Y1:5 Y2:9\nA\n',
    );
    expect(cues[0]).toMatchObject({ start: 1500, end: 2250 });
  });

  it('skips unreadable blocks with a warning that says where they are', () => {
    const { cues, warnings } = parseSrt(
      '1\n00:00:01,000 --> 00:00:02,000\nA\n\n2\nnot a time --> either\nB\n\njust text\n',
    );
    expect(cues).toHaveLength(1);
    expect(warnings).toEqual([
      expect.objectContaining({ line: 6 }),
      expect.objectContaining({ line: 9 }),
    ]);
  });

  it('warns, but keeps, cues whose end is not after their start', () => {
    const { cues, warnings } = parseSrt(
      '1\n00:00:02,000 --> 00:00:01,000\nA\n',
    );
    expect(cues).toHaveLength(1);
    expect(warnings).toHaveLength(1);
  });

  it('reads Windows-1252 files with Spanish characters', () => {
    const latin1 = Uint8Array.from(
      Buffer.from(
        '1\n00:00:01,000 --> 00:00:02,000\n¿Qué tal, señor?\n',
        'latin1',
      ),
    );
    const { text, encoding } = decodeSubtitleFile(latin1);
    expect(encoding).toBe('windows-1252');
    expect(parseSrt(text).cues[0].text).toBe('¿Qué tal, señor?');
  });

  it('ignores a UTF-8 byte order mark', () => {
    const bytes = Uint8Array.from([
      0xef,
      0xbb,
      0xbf,
      ...Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nAñ\n', 'utf8'),
    ]);
    const { text, encoding } = decodeSubtitleFile(bytes);
    expect(encoding).toBe('utf-8');
    expect(parseSrt(text).cues).toEqual([
      { start: 1000, end: 2000, text: 'Añ' },
    ]);
  });
});

describe('serializeSrt', () => {
  const cues = [
    { start: 1000, end: 2000, text: 'First' },
    { start: 3000, end: 4000, text: '' },
    { start: 5000, end: 6500, text: 'Third\nline two' },
  ];

  it('renumbers from 1 and leaves out empty cues by default', () => {
    expect(serializeSrt(cues)).toBe(
      '1\n00:00:01,000 --> 00:00:02,000\nFirst\n\n' +
        '2\n00:00:05,000 --> 00:00:06,500\nThird\nline two\n',
    );
  });

  it('can keep empty cues and write CRLF', () => {
    const out = serializeSrt(cues, { emptyCues: 'keep', lineEnding: '\r\n' });
    expect(out.split('\r\n\r\n')).toHaveLength(3);
    expect(out).not.toMatch(/[^\r]\n/);
  });

  it('removes blank lines inside a cue, which would end it early', () => {
    expect(serializeSrt([{ start: 0, end: 1000, text: 'A\n\nB' }])).toBe(
      '1\n00:00:00,000 --> 00:00:01,000\nA\nB\n',
    );
  });

  it('round-trips', () => {
    const text = serializeSrt(cues);
    expect(serializeSrt(parseSrt(text).cues)).toBe(text);
  });
});
