// SPDX-License-Identifier: AGPL-3.0-only
import { allowedOrigins, validateEnv } from './env.js';

const REQUIRED = {
  MONGODB_URI: 'mongodb://localhost/pautado',
  JWT_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('applies defaults for everything optional', () => {
    expect(validateEnv(REQUIRED)).toEqual({
      ...REQUIRED,
      PORT: 3000,
      JWT_EXPIRES_IN_SECONDS: 43200,
      CORS_ORIGINS: [],
      ALLOW_REGISTRATION: false,
      CUE_LOCK_TTL_SECONDS: 120,
      LOG_LEVEL: 'info',
      LOG_FORMAT: 'json',
      METRICS_TOKEN: null,
      PUBLIC_URL: null,
      TRUST_PROXY: false,
      INSTANCE_OPERATOR: null,
      INSTANCE_CONTACT_EMAIL: null,
      INSTANCE_LEGAL_NOTICE: null,
      INSTANCE_DATA_LOCATION: null,
      MAIL_TRANSPORT: 'none',
      SMTP_URL: null,
      MAIL_FROM: null,
      SOURCE_CODE_URL: 'https://github.com/inixio-dev/pautado',
    });
  });

  it('reads every setting', () => {
    const env = validateEnv({
      ...REQUIRED,
      PORT: '8080',
      JWT_EXPIRES_IN_SECONDS: '60',
      CORS_ORIGINS: ' https://a.example , https://b.example ,',
      ALLOW_REGISTRATION: 'true',
      CUE_LOCK_TTL_SECONDS: '30',
      LOG_LEVEL: 'debug',
      LOG_FORMAT: 'pretty',
      METRICS_TOKEN: 'a-long-enough-metrics-token',
    });
    expect(env).toMatchObject({
      LOG_LEVEL: 'debug',
      LOG_FORMAT: 'pretty',
      METRICS_TOKEN: 'a-long-enough-metrics-token',
      PORT: 8080,
      JWT_EXPIRES_IN_SECONDS: 60,
      CORS_ORIGINS: ['https://a.example', 'https://b.example'],
      ALLOW_REGISTRATION: true,
      CUE_LOCK_TTL_SECONDS: 30,
    });
  });

  it('only opens registration for the exact value "true"', () => {
    expect(
      validateEnv({ ...REQUIRED, ALLOW_REGISTRATION: '1' }).ALLOW_REGISTRATION,
    ).toBe(false);
    expect(
      validateEnv({ ...REQUIRED, ALLOW_REGISTRATION: 'yes' })
        .ALLOW_REGISTRATION,
    ).toBe(false);
  });

  it('lists every problem at once', () => {
    expect(() =>
      validateEnv({
        JWT_SECRET: 'short',
        PORT: 'abc',
        CUE_LOCK_TTL_SECONDS: '-5',
      }),
    ).toThrow(
      [
        'Invalid configuration:',
        '- MONGODB_URI is required',
        '- JWT_SECRET is required and must be at least 32 characters long',
        '- PORT must be a positive integer',
        '- CUE_LOCK_TTL_SECONDS must be a positive integer',
      ].join('\n'),
    );
  });

  it('checks the logging and metrics settings', () => {
    expect(() => validateEnv({ ...REQUIRED, LOG_LEVEL: 'loud' })).toThrow(
      /LOG_LEVEL must be one of silent, fatal/,
    );
    expect(() => validateEnv({ ...REQUIRED, LOG_FORMAT: 'xml' })).toThrow(
      /LOG_FORMAT must be json or pretty/,
    );
    expect(() => validateEnv({ ...REQUIRED, METRICS_TOKEN: 'short' })).toThrow(
      /METRICS_TOKEN must be at least 16 characters/,
    );
    expect(() =>
      validateEnv({ ...REQUIRED, PUBLIC_URL: 'pautado.app' }),
    ).toThrow(/PUBLIC_URL must be an http\(s\) origin/);
    expect(() =>
      validateEnv({ ...REQUIRED, PUBLIC_URL: 'https://pautado.app/app' }),
    ).toThrow(/PUBLIC_URL must be an http\(s\) origin/);
    expect(() => validateEnv({ ...REQUIRED, TRUST_PROXY: 'true' })).toThrow(
      /TRUST_PROXY=true/,
    );
    expect(() =>
      validateEnv({ ...REQUIRED, MAIL_TRANSPORT: 'pigeon' }),
    ).toThrow(/MAIL_TRANSPORT must be one of/);
    expect(() => validateEnv({ ...REQUIRED, MAIL_TRANSPORT: 'smtp' })).toThrow(
      /needs SMTP_URL[\s\S]*needs MAIL_FROM[\s\S]*needs PUBLIC_URL/,
    );
    expect(() =>
      validateEnv({ ...REQUIRED, SOURCE_CODE_URL: 'ftp://x' }),
    ).toThrow(/SOURCE_CODE_URL/);
  });

  it('reads the deployment settings', () => {
    const env = validateEnv({
      ...REQUIRED,
      PUBLIC_URL: 'https://pautado.app/',
      TRUST_PROXY: '1',
      INSTANCE_OPERATOR: 'Someone',
      MAIL_TRANSPORT: 'smtp',
      SMTP_URL: 'smtps://user:secret@smtp.example.com',
      MAIL_FROM: 'Pautado <no-reply@pautado.app>',
      SOURCE_CODE_URL: 'https://git.example.org/fork/',
    });
    expect(env).toMatchObject({
      PUBLIC_URL: 'https://pautado.app',
      TRUST_PROXY: 1,
      INSTANCE_OPERATOR: 'Someone',
      MAIL_TRANSPORT: 'smtp',
      SOURCE_CODE_URL: 'https://git.example.org/fork',
    });
    expect(
      validateEnv({ ...REQUIRED, TRUST_PROXY: 'loopback' }).TRUST_PROXY,
    ).toBe('loopback');
    expect(
      allowedOrigins({
        CORS_ORIGINS: ['https://a.example', 'https://pautado.app'],
        PUBLIC_URL: 'https://pautado.app',
      }),
    ).toEqual(['https://a.example', 'https://pautado.app']);
  });

  it('rejects fractional and zero numbers', () => {
    expect(() => validateEnv({ ...REQUIRED, PORT: '0' })).toThrow(/PORT/);
    expect(() =>
      validateEnv({ ...REQUIRED, JWT_EXPIRES_IN_SECONDS: '1.5' }),
    ).toThrow(/JWT_EXPIRES_IN_SECONDS/);
  });
});
