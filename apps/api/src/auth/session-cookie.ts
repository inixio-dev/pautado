// SPDX-License-Identifier: AGPL-3.0-only
import type { CookieOptions } from 'express';
import type { IncomingHttpHeaders } from 'node:http';

export const SESSION_COOKIE = 'pautado_session';
export const CSRF_HEADER = 'x-csrf-protection';
export const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function sessionCookieOptions(
  secure: boolean,
  maxAgeSeconds: number,
): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSeconds * 1000,
  };
}

export function readCookie(
  headers: IncomingHttpHeaders,
  name: string,
): string | null {
  const header = headers.cookie;
  if (!header) {
    return null;
  }
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) {
      const value = part.slice(index + 1).trim();
      try {
        return decodeURIComponent(value) || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function bearerToken(headers: IncomingHttpHeaders): string | null {
  const [scheme, token] = headers.authorization?.split(' ') ?? [];
  return scheme === 'Bearer' && token ? token : null;
}
