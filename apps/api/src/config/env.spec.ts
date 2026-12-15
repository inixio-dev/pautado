// SPDX-License-Identifier: AGPL-3.0-only
import { validateEnv } from './env.js';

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
    });
    expect(env).toMatchObject({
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

  it('rejects fractional and zero numbers', () => {
    expect(() => validateEnv({ ...REQUIRED, PORT: '0' })).toThrow(/PORT/);
    expect(() =>
      validateEnv({ ...REQUIRED, JWT_EXPIRES_IN_SECONDS: '1.5' }),
    ).toThrow(/JWT_EXPIRES_IN_SECONDS/);
  });
});
