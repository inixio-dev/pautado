// SPDX-License-Identifier: AGPL-3.0-only
import { DUMMY_HASH, hashPassword, verifyPassword } from './password.js';

describe('passwords', () => {
  it('verifies the right password and rejects others', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(await verifyPassword('correct horse battery', hash)).toBe(true);
    expect(await verifyPassword('correct horse batterY', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('salts every hash and never contains the password', async () => {
    const [a, b] = await Promise.all([
      hashPassword('same password'),
      hashPassword('same password'),
    ]);
    expect(a).not.toBe(b);
    expect(a).not.toContain('same password');
    expect(a).toMatch(
      /^scrypt\$32768\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/,
    );
  });

  it('reads the cost from the stored hash, so it can change later', async () => {
    const hash = await hashPassword('pw');
    const [, , r, p, salt, key] = hash.split('$');
    expect(
      await verifyPassword('pw', ['scrypt', 16384, r, p, salt, key].join('$')),
    ).toBe(false);
  });

  it('rejects malformed or foreign hashes instead of throwing', async () => {
    expect(await verifyPassword('pw', 'not a hash')).toBe(false);
    expect(await verifyPassword('pw', '$2b$10$bcryptlookinghash')).toBe(false);
    expect(await verifyPassword('pw', '')).toBe(false);
  });

  it('has a dummy hash that no password matches', async () => {
    expect(await verifyPassword('', DUMMY_HASH)).toBe(false);
    expect(await verifyPassword('password', DUMMY_HASH)).toBe(false);
  });
});
