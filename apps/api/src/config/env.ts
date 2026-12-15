// SPDX-License-Identifier: AGPL-3.0-only
export interface Env {
  PORT: number;
  MONGODB_URI: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN_SECONDS: number;
  CORS_ORIGINS: string[];
  ALLOW_REGISTRATION: boolean;
  CUE_LOCK_TTL_SECONDS: number;
  LOG_LEVEL: LogLevel;
  LOG_FORMAT: 'json' | 'pretty';
  METRICS_TOKEN: string | null;
  PUBLIC_URL: string | null;
  TRUST_PROXY: boolean | number | string;
  INSTANCE_OPERATOR: string | null;
  INSTANCE_CONTACT_EMAIL: string | null;
  INSTANCE_LEGAL_NOTICE: string | null;
  INSTANCE_DATA_LOCATION: string | null;
  MAIL_TRANSPORT: MailTransport;
  SMTP_URL: string | null;
  MAIL_FROM: string | null;
  SOURCE_CODE_URL: string;
}

export const MAIL_TRANSPORTS = ['none', 'log', 'smtp'] as const;
export type MailTransport = (typeof MAIL_TRANSPORTS)[number];
export const DEFAULT_SOURCE_CODE_URL = 'https://github.com/inixio-dev/pautado';

export const LOG_LEVELS = [
  'silent',
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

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

  const LOG_LEVEL = (str('LOG_LEVEL') || 'info') as LogLevel;
  if (!LOG_LEVELS.includes(LOG_LEVEL)) {
    errors.push(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`);
  }
  const LOG_FORMAT = str('LOG_FORMAT') || 'json';
  if (LOG_FORMAT !== 'json' && LOG_FORMAT !== 'pretty') {
    errors.push('LOG_FORMAT must be json or pretty');
  }
  const METRICS_TOKEN = str('METRICS_TOKEN') || null;
  if (METRICS_TOKEN !== null && METRICS_TOKEN.length < 16) {
    errors.push('METRICS_TOKEN must be at least 16 characters long');
  }

  const PUBLIC_URL = str('PUBLIC_URL').replace(/\/+$/, '') || null;
  if (PUBLIC_URL !== null) {
    try {
      const url = new URL(PUBLIC_URL);
      if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/') {
        throw new Error();
      }
    } catch {
      errors.push(
        'PUBLIC_URL must be an http(s) origin such as https://pautado.app',
      );
    }
  }
  const trustProxy = str('TRUST_PROXY');
  const TRUST_PROXY =
    trustProxy === '' || trustProxy === 'false'
      ? false
      : /^\d+$/.test(trustProxy)
        ? Number(trustProxy)
        : trustProxy;
  if (trustProxy === 'true') {
    errors.push(
      'TRUST_PROXY=true would trust any client; give the number of proxies, e.g. 1',
    );
  }
  const optional = (key: string) => str(key) || null;

  const MAIL_TRANSPORT = (str('MAIL_TRANSPORT') || 'none') as MailTransport;
  if (!MAIL_TRANSPORTS.includes(MAIL_TRANSPORT)) {
    errors.push(`MAIL_TRANSPORT must be one of ${MAIL_TRANSPORTS.join(', ')}`);
  }
  const SMTP_URL = optional('SMTP_URL');
  const MAIL_FROM = optional('MAIL_FROM');
  if (MAIL_TRANSPORT === 'smtp') {
    if (!SMTP_URL || !/^smtps?:\/\//.test(SMTP_URL)) {
      errors.push(
        'MAIL_TRANSPORT=smtp needs SMTP_URL, such as smtps://user:password@smtp.example.com',
      );
    }
    if (!MAIL_FROM) {
      errors.push(
        'MAIL_TRANSPORT=smtp needs MAIL_FROM, such as "Pautado <no-reply@pautado.app>"',
      );
    }
    if (PUBLIC_URL === null) {
      errors.push(
        'MAIL_TRANSPORT=smtp needs PUBLIC_URL, to put links in the emails',
      );
    }
  }
  const SOURCE_CODE_URL = (
    str('SOURCE_CODE_URL') || DEFAULT_SOURCE_CODE_URL
  ).replace(/\/+$/, '');
  if (!/^https?:\/\//.test(SOURCE_CODE_URL)) {
    errors.push('SOURCE_CODE_URL must be an http(s) address');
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
    LOG_LEVEL,
    LOG_FORMAT: LOG_FORMAT as Env['LOG_FORMAT'],
    METRICS_TOKEN,
    PUBLIC_URL,
    TRUST_PROXY,
    INSTANCE_OPERATOR: optional('INSTANCE_OPERATOR'),
    INSTANCE_CONTACT_EMAIL: optional('INSTANCE_CONTACT_EMAIL'),
    INSTANCE_LEGAL_NOTICE: optional('INSTANCE_LEGAL_NOTICE'),
    INSTANCE_DATA_LOCATION: optional('INSTANCE_DATA_LOCATION'),
    MAIL_TRANSPORT,
    SMTP_URL,
    MAIL_FROM,
    SOURCE_CODE_URL,
  };

  if (errors.length > 0) {
    throw new Error(`Invalid configuration:\n- ${errors.join('\n- ')}`);
  }
  return env;
}

export function allowedOrigins(env: Pick<Env, 'CORS_ORIGINS' | 'PUBLIC_URL'>) {
  return [
    ...new Set([
      ...env.CORS_ORIGINS,
      ...(env.PUBLIC_URL ? [env.PUBLIC_URL] : []),
    ]),
  ];
}
