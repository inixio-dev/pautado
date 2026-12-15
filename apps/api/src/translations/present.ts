// SPDX-License-Identifier: AGPL-3.0-only
import type { Cue as SubtitleCue } from '@pautado/subtitles';
import type { CueDocument, TranslationDocument } from '../database/schemas.js';

export interface Progress {
  total: number;
  translated: number;
}

export function presentTranslation(
  translation: TranslationDocument,
  progress?: Progress,
) {
  return {
    id: translation.id as string,
    projectId: translation.project.toString(),
    mediaId: translation.media.toString(),
    sourceLang: translation.sourceLang,
    targetLang: translation.targetLang,
    status: translation.status,
    progress: progress ?? { total: 0, translated: 0 },
  };
}

export function presentCue(cue: CueDocument, now = new Date()) {
  const lock = cue.lock && cue.lock.expiresAt > now ? cue.lock : null;
  return {
    id: cue.id as string,
    translationId: cue.translation.toString(),
    start: cue.start,
    end: cue.end,
    source: cue.source,
    text: cue.text,
    version: cue.version,
    lock: lock
      ? {
          userId: lock.user.toString(),
          name: lock.name,
          expiresAt: lock.expiresAt.toISOString(),
        }
      : null,
    lastEditedBy: cue.lastEditedBy
      ? {
          userId: cue.lastEditedBy.user.toString(),
          name: cue.lastEditedBy.name,
        }
      : null,
  };
}

export function toSubtitleCue(
  cue: CueDocument,
  content: 'text' | 'source',
): SubtitleCue {
  return {
    start: cue.start,
    end: cue.end,
    text: content === 'source' ? cue.source : cue.text,
  };
}
