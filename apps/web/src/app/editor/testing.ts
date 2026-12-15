// SPDX-License-Identifier: AGPL-3.0-only
import type { Cue } from '../core/models';

export function cue(id: string, start: number, end: number, extra: Partial<Cue> = {}): Cue {
  return {
    id,
    translationId: 't1',
    start,
    end,
    source: `Source ${id}`,
    text: '',
    version: 1,
    lock: null,
    lastEditedBy: null,
    ...extra,
  };
}
