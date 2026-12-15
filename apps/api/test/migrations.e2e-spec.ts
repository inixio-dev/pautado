// SPDX-License-Identifier: AGPL-3.0-only
import { Logger } from '@nestjs/common';
import {
  MIGRATIONS,
  NewerDatabaseError,
  runMigrations,
} from '../src/database/migrations.js';
import type { Migration } from '../src/database/migrations.js';
import { useTestApp } from './helpers.js';

const { db } = useTestApp();
const quiet = new Logger('test');
vi.spyOn(quiet, 'log').mockImplementation(() => undefined);

const counter = (id: string, calls: string[]): Migration => ({
  id,
  description: id,
  async up(connection, session) {
    calls.push(id);
    await connection
      .collection('migration_test')
      .insertOne({ id }, { session });
  },
});

afterEach(async () => {
  await db()
    .collection('migrations')
    .deleteMany({ _id: { $regex: '^test-' } as never });
  await db().collection('migration_test').deleteMany({});
});

it('applies each migration once, in order', async () => {
  const calls: string[] = [];
  const list = [
    ...MIGRATIONS,
    counter('test-a', calls),
    counter('test-b', calls),
  ];
  expect(await runMigrations(db(), list, quiet)).toEqual(['test-a', 'test-b']);
  expect(await runMigrations(db(), list, quiet)).toEqual([]);
  expect(calls).toEqual(['test-a', 'test-b']);
});

it('rolls a failed migration back and stops there', async () => {
  const calls: string[] = [];
  const failing: Migration = {
    id: 'test-fail',
    description: 'fails halfway',
    async up(connection, session) {
      await connection
        .collection('migration_test')
        .insertOne({ id: 'half' }, { session });
      throw new Error('boom');
    },
  };
  await expect(
    runMigrations(
      db(),
      [...MIGRATIONS, failing, counter('test-after', calls)],
      quiet,
    ),
  ).rejects.toThrow('boom');
  expect(await db().collection('migration_test').countDocuments()).toBe(0);
  expect(calls).toEqual([]);
  expect(
    await db()
      .collection('migrations')
      .countDocuments({ _id: 'test-fail' as never }),
  ).toBe(0);
});

it('refuses a database migrated by a newer version', async () => {
  await db()
    .collection('migrations')
    .insertOne({ _id: 'test-future' as never, appliedAt: new Date() });
  await expect(runMigrations(db(), MIGRATIONS, quiet)).rejects.toBeInstanceOf(
    NewerDatabaseError,
  );
});

it('runs one migration at a time across concurrent starts', async () => {
  const calls: string[] = [];
  const list = [...MIGRATIONS, counter('test-once', calls)];
  await Promise.all([
    runMigrations(db(), list, quiet),
    runMigrations(db(), list, quiet),
    runMigrations(db(), list, quiet),
  ]);
  expect(calls).toEqual(['test-once']);
});
