// SPDX-License-Identifier: MIT
export interface Cue {
  start: number;
  end: number;
  text: string;
  id?: string;
  settings?: string;
}

/** The longest text a single subtitle may hold, in characters. */
export const MAX_CUE_TEXT = 1000;

export type SubtitleFormat = 'srt' | 'vtt';

export interface ParseWarning {
  line: number;
  message: string;
}

export interface ParseResult {
  cues: Cue[];
  warnings: ParseWarning[];
}

export interface SerializeOptions {
  emptyCues?: 'omit' | 'keep';
  lineEnding?: '\n' | '\r\n';
}
