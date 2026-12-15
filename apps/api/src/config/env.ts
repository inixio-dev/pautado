// SPDX-License-Identifier: AGPL-3.0-only
export interface Env {
  PORT: number;
  MONGODB_URI: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN_SECONDS: number;
  CORS_ORIGINS: string[];
  ALLOW_REGISTRATION: boolean;
  CUE_LOCK_TTL_SECONDS: number;
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];
  const str = (key: string) =>
    typeof raw[key] === 'string' ? (raw[key] as string).trim() : '';

  const int = (key: string, fallback: number) => {
    const value = str(key);
    if (value === '') return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      errors.push(`${key} must be a positive integer`);
    }
    return parsed;
  };

  const MONGODB_URI = str('MONGODB_URI');
  if (!MONGODB_URI) {
    errors.push('MONGODB_URI is required');
  }

  const JWT_SECRET = str('JWT_SECRET');
  if (JWT_SECRET.length < 32) {
    errors.push(
      'JWT_SECRET is required and must be at least 32 characters long',
    );
  }

  const env: Env = {
    PORT: int('PORT', 3000),
    MONGODB_URI,
    JWT_SECRET,
    JWT_EXPIRES_IN_SECONDS: int('JWT_EXPIRES_IN_SECONDS', 12 * 60 * 60),
    CORS_ORIGINS: str('CORS_ORIGINS')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    ALLOW_REGISTRATION: str('ALLOW_REGISTRATION') === 'true',
    CUE_LOCK_TTL_SECONDS: int('CUE_LOCK_TTL_SECONDS', 120),
  };

  if (errors.length > 0) {
    throw new Error(`Invalid configuration:\n- ${errors.join('\n- ')}`);
  }
  return env;
}
