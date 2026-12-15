// SPDX-License-Identifier: MIT
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;

const TIMESTAMP = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})$/;

export function parseTimestamp(value: string): number | null {
  const match = TIMESTAMP.exec(value.trim());
  if (!match) {
    return null;
  }
  const [, hours = '0', minutes, seconds, fraction] = match;
  if (Number(minutes) > 59 || Number(seconds) > 59) {
    return null;
  }
  return (
    Number(hours) * MS_PER_HOUR +
    Number(minutes) * MS_PER_MINUTE +
    Number(seconds) * MS_PER_SECOND +
    Number(fraction.padEnd(3, '0'))
  );
}

export function formatTimestamp(ms: number, format: 'srt' | 'vtt'): string {
  if (!Number.isInteger(ms) || ms < 0) {
    throw new RangeError(`Invalid time: ${ms}`);
  }
  const hours = Math.floor(ms / MS_PER_HOUR);
  const minutes = Math.floor((ms % MS_PER_HOUR) / MS_PER_MINUTE);
  const seconds = Math.floor((ms % MS_PER_MINUTE) / MS_PER_SECOND);
  const millis = ms % MS_PER_SECOND;
  const separator = format === 'srt' ? ',' : '.';
  return (
    `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}` +
    `${separator}${pad(millis, 3)}`
  );
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0');
}
