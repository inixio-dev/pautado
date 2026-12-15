// SPDX-License-Identifier: AGPL-3.0-only
import { Logger } from '@nestjs/common';
import type { ClientSession, Connection, mongo } from 'mongoose';

export interface Migration {
  id: string;
  description: string;
  up(connection: Connection, session: ClientSession): Promise<void>;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    id: '0001-account-security',
    description: 'Give every account a session version and an enabled state',
    async up(connection, session) {
      const users = connection.collection('users');
      await users.updateMany(
        { tokenVersion: { $exists: false } },
        { $set: { tokenVersion: 0 } },
        { session },
      );
      await users.updateMany(
        { disabledAt: { $exists: false } },
        { $set: { disabledAt: null } },
        { session },
      );
    },
  },
];

const LOCK_ID = 'lock';
const LOCK_MILLISECONDS = 10 * 60_000;
const WAIT_MILLISECONDS = 500;

export class NewerDatabaseError extends Error {}

interface AppliedMigration {
  _id: string;
  appliedAt: Date;
}

interface MigrationLock {
  _id: string;
  until: Date;
}

export async function migrationStatus(
  connection: Connection,
  migrations: readonly Migration[] = MIGRATIONS,
) {
  const applied = await connection
    .collection<AppliedMigration>('migrations')
    .find()
    .toArray();
  const appliedIds = new Set(applied.map((m) => m._id));
  const known = new Set(migrations.map((m) => m.id));
  return {
    applied: applied.filter((m) => known.has(m._id)),
    pending: migrations.filter((m) => !appliedIds.has(m.id)),
    unknown: applied.filter((m) => !known.has(m._id)).map((m) => m._id),
  };
}

export async function runMigrations(
  connection: Connection,
  migrations: readonly Migration[] = MIGRATIONS,
  logger = new Logger('Migrations'),
): Promise<string[]> {
  const locks = connection.collection<MigrationLock>('migration_lock');
  const owner = await acquire(locks);
  try {
    const { pending, unknown } = await migrationStatus(connection, migrations);
    if (unknown.length > 0) {
      throw new NewerDatabaseError(
        `The database was migrated by a newer version of Pautado (${unknown.join(', ')}). Run that version or restore a backup.`,
      );
    }
    for (const migration of pending) {
      await connection.transaction(async (session) => {
        await migration.up(connection, session);
        await connection
          .collection<AppliedMigration>('migrations')
          .insertOne({ _id: migration.id, appliedAt: new Date() }, { session });
      });
      logger.log(
        { migration: migration.id, description: migration.description },
        'Migration applied',
      );
    }
    return pending.map((m) => m.id);
  } finally {
    await locks.deleteOne({ _id: LOCK_ID, until: owner });
  }
}

async function acquire(locks: mongo.Collection<MigrationLock>): Promise<Date> {
  for (;;) {
    const until = new Date(Date.now() + LOCK_MILLISECONDS);
    try {
      const result = await locks.updateOne(
        { _id: LOCK_ID, until: { $lt: new Date() } },
        { $set: { until } },
        { upsert: true },
      );
      if (result.upsertedCount === 1 || result.modifiedCount === 1) {
        return until;
      }
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) {
        throw error;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, WAIT_MILLISECONDS));
  }
}
