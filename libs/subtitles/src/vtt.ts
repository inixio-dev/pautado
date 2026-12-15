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
const NON_CUE_BLOCKS = /^(NOTE|STYLE|REGION)(\s|$)/;

export function parseVtt(text: string): ParseResult {
  const cues: Cue[] = [];
  const warnings: ParseWarning[] = [];
  const blocks = splitBlocks(text);

  if (blocks.length > 0 && /^WEBVTT(\s|$)/.test(blocks[0].lines[0])) {
    blocks.shift();
  } else {
    warnings.push({ line: 1, message: 'Missing WEBVTT header' });
  }

  for (const block of blocks) {
    if (NON_CUE_BLOCKS.test(block.lines[0])) {
      continue;
    }
    const timingIndex = block.lines[0].includes(ARROW) ? 0 : 1;
    const timingLine = block.lines[timingIndex];
    if (!timingLine?.includes(ARROW)) {
      warnings.push({
        line: block.line,
        message: 'Block without a timing line; skipped',
      });
      continue;
    }

    const [left, right = ''] = timingLine.split(ARROW);
    const [endToken = '', ...settings] = right.trim().split(/\s+/);
    const start = parseTimestamp(left);
    const end = parseTimestamp(endToken);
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

    const cue: Cue = {
      start,
      end,
      text: block.lines.slice(timingIndex + 1).join('\n'),
    };
    if (timingIndex === 1) {
      cue.id = block.lines[0].trim();
    }
    if (settings.length > 0) {
      cue.settings = settings.join(' ');
    }
    cues.push(cue);
  }

  return { cues, warnings };
}

export function serializeVtt(
  cues: Cue[],
  options: SerializeOptions = {},
): string {
  const { emptyCues = 'omit', lineEnding = '\n' } = options;
  const blocks = cues
    .map((cue) => ({ cue, lines: cueTextLines(cue.text) }))
    .filter(({ lines }) => emptyCues === 'keep' || lines.length > 0)
    .map(({ cue, lines }) => {
      const timing =
        `${formatTimestamp(cue.start, 'vtt')} ${ARROW} ${formatTimestamp(cue.end, 'vtt')}` +
        (cue.settings ? ` ${cue.settings}` : '');
      return [...(cue.id ? [cue.id] : []), timing, ...lines].join(lineEnding);
    });
  return ['WEBVTT', ...blocks].join(lineEnding + lineEnding) + lineEnding;
}
