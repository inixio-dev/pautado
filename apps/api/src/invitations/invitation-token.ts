// SPDX-License-Identifier: AGPL-3.0-only
import { createHash, randomBytes } from 'node:crypto';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

export function newInvitationToken(): string {
  return randomBytes(24).toString('base64url');
}

export function isInvitationToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
