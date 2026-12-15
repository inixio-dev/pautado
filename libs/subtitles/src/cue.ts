// SPDX-License-Identifier: MIT
export interface Cue {
  start: number;
  end: number;
  text: string;
  id?: string;
  settings?: string;
}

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
