// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';
import { ROLE_LABELS, STATUS_LABELS } from './roles';
import type { ProjectRole, TranslationStatus } from './models';

export const genericError = () => $localize`:@@errors.generic:Something went wrong. Try again.`;
export const offlineError = () =>
  $localize`:@@errors.offline:Can't reach the server. Check your connection and try again.`;

const role = (value: string) => ROLE_LABELS[value as ProjectRole] ?? value;
const status = (value: string) => STATUS_LABELS[value as TranslationStatus] ?? value;

const FIXED: Record<string, () => string> = {
  'A project needs at least one owner': () =>
    $localize`:@@errors.needsOwner:A project needs at least one owner.`,
  'Already a member': () => $localize`:@@errors.alreadyMember:They are already a member.`,
  'Cue not found': () => $localize`:@@errors.cueNotFound:That subtitle no longer exists.`,
  'Invitation not found': () =>
    $localize`:@@errors.invitationNotFound:That invitation no longer exists.`,
  'Media not found': () => $localize`:@@errors.mediaNotFound:That media no longer exists.`,
  'No account uses that email': () =>
    $localize`:@@errors.noAccount:No account uses that email. Send them an invitation link instead.`,
  'Not a member': () => $localize`:@@errors.notMember:They are not a member of this project.`,
  'Not an SRT or WebVTT file': () =>
    $localize`:@@errors.notSubtitles:That is not an SRT or WebVTT file.`,
  'Project not found': () =>
    $localize`:@@errors.projectNotFound:This project does not exist or you are not a member.`,
  'Registration is closed on this server': () =>
    $localize`:@@errors.registrationClosed:This server does not accept new accounts. Ask for an invitation link.`,
  'That email is already registered': () =>
    $localize`:@@errors.emailTaken:That email is already registered. Sign in instead.`,
  'Translation not found': () =>
    $localize`:@@errors.translationNotFound:This translation does not exist or you are not a member of its project.`,
  'Wrong password': () => $localize`:@@errors.wrongPassword:Wrong password.`,
  'This password reset link is not valid or has expired': () =>
    $localize`:@@errors.resetInvalid:This link is not valid or has expired. Ask for a new one.`,
  'Password recovery is not available on this server': () =>
    $localize`:@@errors.resetUnavailable:This server cannot send emails. Ask the people who run it to reset your password.`,
  'The email could not be sent. Try again later.': () =>
    $localize`:@@errors.emailFailed:The email could not be sent. Try again later.`,
  'Account not found': () => $localize`:@@errors.accountNotFound:That account no longer exists.`,
  'Wrong email or password': () => $localize`:@@errors.wrongCredentials:Wrong email or password.`,
  'This invitation is not valid or has expired': () =>
    $localize`:@@invite.invalid:This invitation is not valid or has expired. Ask the project owner for a new link.`,
  'The file has no readable subtitles': () =>
    $localize`:@@errors.noSubtitles:The file has no readable subtitles.`,
  'Changing the original text needs the reviewer role': () =>
    $localize`:@@errors.sourceNeedsReviewer:Only reviewers can change the original text.`,
  'The project changed meanwhile; reload and try again': () =>
    $localize`:@@errors.projectChanged:Someone changed this project at the same time. Reload and try again.`,
  'The status changed meanwhile; reload and try again': () =>
    $localize`:@@errors.statusChanged:The status changed meanwhile. Reload and try again.`,
  'Cues can only be imported while the translation is in progress': () =>
    $localize`:@@errors.importNeedsProgress:Subtitles can only be imported while the translation is in progress.`,
  'Someone is editing this translation; ask them to release their cues': () =>
    $localize`:@@errors.importWhileEditing:Someone is editing this translation. Ask them to finish first.`,
  'The translation is approved; reopen it to make changes': () =>
    $localize`:@@errors.approved:This translation is approved. Reopen the review to change it.`,
  'Lock the cue before editing it (your lock may have expired)': () =>
    $localize`:@@errors.lockFirst:Your lock on this subtitle expired.`,
};

const PATTERNS: [RegExp, (...groups: string[]) => string][] = [
  [
    /^This needs the (\w+) role in the project$/,
    (minimum) => $localize`:@@errors.needsRole:This needs the ${role(minimum)}:role: role.`,
  ],
  [
    /^Cannot go from (\w+) to (\w+)$/,
    (from, to) =>
      $localize`:@@errors.badTransition:A translation cannot go from ${status(from)}:from: to ${status(to)}:to:.`,
  ],
  [
    /^Moving to (\w+) needs the (\w+) role$/,
    (to, required) =>
      $localize`:@@errors.transitionNeedsRole:Moving to ${status(to)}:status: needs the ${role(required)}:role: role.`,
  ],
  [
    /^While (\w+), editing needs the (\w+) role$/,
    (current, required) =>
      $localize`:@@errors.editNeedsRole:While ${status(current)}:status:, editing needs the ${role(required)}:role: role.`,
  ],
  [
    /^(.+) is editing this cue$/,
    (name) => $localize`:@@errors.cueLocked:${name}:name: is editing this subtitle.`,
  ],
  [
    /^The cue changed since version \d+/,
    () => $localize`:@@errors.cueChanged:Someone else changed this subtitle meanwhile.`,
  ],
];

export function serverMessage(message: string): string {
  const fixed = FIXED[message];
  if (fixed) {
    return fixed();
  }
  for (const [pattern, translate] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) {
      return translate(...match.slice(1));
    }
  }
  return message;
}

export function apiErrorMessage(error: unknown, fallback = genericError()): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  if (error.status === 0 || error.status >= 500) {
    return offlineError();
  }
  const message: unknown = error.error?.message;
  if (Array.isArray(message) && message.length > 0) {
    return message.map((part) => serverMessage(String(part))).join('. ');
  }
  return typeof message === 'string' && message ? serverMessage(message) : fallback;
}

export function conflictCue<T>(error: unknown): T | null {
  return error instanceof HttpErrorResponse && error.status === 409
    ? ((error.error?.cue as T | undefined) ?? null)
    : null;
}
