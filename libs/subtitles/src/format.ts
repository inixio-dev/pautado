// SPDX-License-Identifier: MIT
import type {
  Cue,
  ParseResult,
  SerializeOptions,
  SubtitleFormat,
} from './cue.js';
import { parseSrt, serializeSrt } from './srt.js';
import { parseVtt, serializeVtt } from './vtt.js';

export const SUBTITLE_FORMATS: readonly SubtitleFormat[] = ['srt', 'vtt'];

export function detectFormat(text: string): SubtitleFormat | null {
  const content = text.replace(/^\uFEFF/, '').trimStart();
  if (/^WEBVTT(\s|$)/.test(content)) {
    return 'vtt';
  }
  if (/\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(content)) {
    return 'srt';
  }
  return null;
}

export function parseSubtitles(
  text: string,
  format: SubtitleFormat,
): ParseResult {
  return format === 'vtt' ? parseVtt(text) : parseSrt(text);
}

export function serializeSubtitles(
  cues: Cue[],
  format: SubtitleFormat,
  options?: SerializeOptions,
): string {
  return format === 'vtt'
    ? serializeVtt(cues, options)
    : serializeSrt(cues, options);
}
