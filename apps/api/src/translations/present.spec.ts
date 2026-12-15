// SPDX-License-Identifier: AGPL-3.0-only
import { Types } from 'mongoose';
import type { CueDocument } from '../database/schemas.js';
import { presentCue, toSubtitleCue } from './present.js';

const userId = new Types.ObjectId();

function cue(overrides: Partial<CueDocument> = {}): CueDocument {
  return {
    id: new Types.ObjectId().toString(),
    translation: new Types.ObjectId(),
    start: 1000,
    end: 2000,
    source: 'Hello',
    text: 'Hola',
    version: 3,
    lock: null,
    lastEditedBy: null,
    ...overrides,
  } as unknown as CueDocument;
}

describe('presentCue', () => {
  const now = new Date('2026-12-15T12:00:00Z');

  it('shows an active lock', () => {
    const expiresAt = new Date(now.getTime() + 60_000);
    const presented = presentCue(
      cue({ lock: { user: userId, name: 'Ana', expiresAt } }),
      now,
    );
    expect(presented.lock).toEqual({
      userId: userId.toString(),
      name: 'Ana',
      expiresAt: expiresAt.toISOString(),
    });
  });

  it('hides a lock that has expired, so clients treat the cue as free', () => {
    const expiresAt = new Date(now.getTime() - 1);
    expect(
      presentCue(cue({ lock: { user: userId, name: 'Ana', expiresAt } }), now)
        .lock,
    ).toBeNull();
  });

  it('does not expose internal fields', () => {
    expect(Object.keys(presentCue(cue(), now)).sort()).toEqual(
      [
        'id',
        'translationId',
        'start',
        'end',
        'source',
        'text',
        'version',
        'lock',
        'lastEditedBy',
      ].sort(),
    );
  });
});

describe('toSubtitleCue', () => {
  it('exports either the translation or the original', () => {
    expect(toSubtitleCue(cue(), 'text')).toEqual({
      start: 1000,
      end: 2000,
      text: 'Hola',
    });
    expect(toSubtitleCue(cue(), 'source')).toEqual({
      start: 1000,
      end: 2000,
      text: 'Hello',
    });
  });
});
