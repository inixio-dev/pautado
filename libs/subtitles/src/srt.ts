// SPDX-License-Identifier: MIT
import { cueTextLines, splitBlocks } from './blocks.js';
import type {
  Cue,
  ParseResult,
  ParseWarning,
  SerializeOptions,
} from './cue.js';
import { formatTimestamp, parseTimestamp } from './timecode.js';

const ARROW = '-->';

export function parseSrt(text: string): ParseResult {
  const cues: Cue[] = [];
  const warnings: ParseWarning[] = [];

  for (const block of splitBlocks(text)) {
    const timingIndex = block.lines.findIndex((l) => l.includes(ARROW));
    if (timingIndex === -1) {
      warnings.push({
        line: block.line,
        message: 'Block without a timing line; skipped',
      });
      continue;
    }
    if (
      timingIndex > 1 ||
      (timingIndex === 1 && !/^\d+$/.test(block.lines[0].trim()))
    ) {
      warnings.push({
        line: block.line,
        message: 'Unexpected text before the timing line; ignored',
      });
    }

    const timingLine = block.lines[timingIndex];
    const [left, right = ''] = timingLine.split(ARROW);
    const start = parseTimestamp(left);
    const end = parseTimestamp(right.trim().split(/\s+/)[0] ?? '');
    if (start === null || end === null) {
      warnings.push({
        line: block.line + timingIndex,
        message: `Invalid timing "${timingLine.trim()}"; block skipped`,
      });
      continue;
    }
    if (end <= start) {
      warnings.push({
        line: block.line + timingIndex,
        message: 'End time is not after start time',
      });
    }

    cues.push({
      start,
      end,
      text: block.lines.slice(timingIndex + 1).join('\n'),
    });
  }

  return { cues, warnings };
}

export function serializeSrt(
  cues: Cue[],
  options: SerializeOptions = {},
): string {
  const { emptyCues = 'omit', lineEnding = '\n' } = options;
  const blocks = cues
    .map((cue) => ({ cue, lines: cueTextLines(cue.text) }))
    .filter(({ lines }) => emptyCues === 'keep' || lines.length > 0)
    .map(({ cue, lines }, i) =>
      [
        String(i + 1),
        `${formatTimestamp(cue.start, 'srt')} ${ARROW} ${formatTimestamp(cue.end, 'srt')}`,
        ...lines,
      ].join(lineEnding),
    );
  return blocks.length === 0
    ? ''
    : blocks.join(lineEnding + lineEnding) + lineEnding;
}
