// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';

export function apiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Try again.',
): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  if (error.status === 0 || error.status >= 500) {
    return "Can't reach the server. Check your connection and try again.";
  }
  const message: unknown = error.error?.message;
  if (Array.isArray(message) && message.length > 0) {
    return message.join('. ');
  }
  return typeof message === 'string' && message ? message : fallback;
}

export function conflictCue<T>(error: unknown): T | null {
  return error instanceof HttpErrorResponse && error.status === 409
    ? ((error.error?.cue as T | undefined) ?? null)
    : null;
}
