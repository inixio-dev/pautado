// SPDX-License-Identifier: AGPL-3.0-only
import { NotFoundException } from '@nestjs/common';
import type { Connection, Model } from 'mongoose';
import { Metrics } from '../observability/metrics.js';
import { DatabaseModule, REPLICA_SET_REQUIRED } from './database.module.js';
import { runMigrations } from './migrations.js';
import { claim, Transactions } from './transactions.js';

vi.mock('./migrations.js', () => ({
  runMigrations: vi.fn(() => Promise.resolve([])),
}));

const connectionWith = (hello: object) =>
  ({
    db: { admin: () => ({ command: () => Promise.resolve(hello) }) },
  }) as unknown as Connection;

describe('DatabaseModule', () => {
  it('starts on a replica set', async () => {
    await expect(
      new DatabaseModule(
        connectionWith({ setName: 'rs0' }),
      ).onApplicationBootstrap(),
    ).resolves.toBeUndefined();
    expect(runMigrations).toHaveBeenCalledOnce();
  });

  it('refuses to start on a standalone server', async () => {
    await expect(
      new DatabaseModule(
        connectionWith({ isWritablePrimary: true }),
      ).onApplicationBootstrap(),
    ).rejects.toThrow(REPLICA_SET_REQUIRED);
  });
});

describe('Transactions', () => {
  const metricValue = async (metrics: Metrics, name: string) =>
    (await metrics.registry.getSingleMetricAsString(name))
      .split('\n')
      .filter((line) => !line.startsWith('#'));

  it('counts committed transactions and retries', async () => {
    const metrics = new Metrics();
    const connection = {
      transaction: async (fn: (session: unknown) => Promise<unknown>) => {
        await fn({}).catch(() => undefined);
        return fn({});
      },
    } as unknown as Connection;
    let calls = 0;
    const result = await new Transactions(connection, metrics).run(
      'demo',
      async () => {
        calls += 1;
        if (calls === 1) throw new Error('write conflict');
        return 'done';
      },
    );
    expect(result).toBe('done');
    expect(await metricValue(metrics, 'pautado_transactions_total')).toEqual([
      'pautado_transactions_total{name="demo",outcome="committed"} 1',
    ]);
    expect(
      await metricValue(metrics, 'pautado_transaction_retries_total'),
    ).toEqual(['pautado_transaction_retries_total{name="demo"} 1']);
  });

  it('counts aborted transactions and passes the error on', async () => {
    const metrics = new Metrics();
    const connection = {
      transaction: (fn: (session: unknown) => Promise<unknown>) => fn({}),
    } as unknown as Connection;
    await expect(
      new Transactions(connection, metrics).run('demo', () =>
        Promise.reject(new Error('nope')),
      ),
    ).rejects.toThrow('nope');
    expect(await metricValue(metrics, 'pautado_transactions_total')).toEqual([
      'pautado_transactions_total{name="demo",outcome="aborted"} 1',
    ]);
  });

  it('claims a parent document or reports it missing', async () => {
    const updateOne = vi
      .fn()
      .mockResolvedValueOnce({ matchedCount: 1 })
      .mockResolvedValueOnce({ matchedCount: 0 });
    const model = { updateOne } as unknown as Model<unknown>;
    const session = {} as never;
    await claim(model, { _id: 'a' }, session, 'Gone');
    expect(updateOne).toHaveBeenCalledWith(
      { _id: 'a' },
      { $inc: { __v: 1 } },
      { session, timestamps: false },
    );
    await expect(
      claim(model, { _id: 'b' }, session, 'Gone'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
