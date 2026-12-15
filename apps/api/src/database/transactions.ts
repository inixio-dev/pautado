// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';
import { Metrics } from '../observability/metrics.js';

export type Session = ClientSession;

@Injectable()
export class Transactions {
  private readonly logger = new Logger(Transactions.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly metrics: Metrics,
  ) {}

  async run<T>(
    name: string,
    work: (session: Session) => Promise<T>,
  ): Promise<T> {
    let attempts = 0;
    let outcome = 'aborted';
    const started = performance.now();
    try {
      const result = await this.connection.transaction((session) => {
        attempts += 1;
        return work(session);
      });
      outcome = 'committed';
      return result;
    } finally {
      const elapsedMs = Math.round(performance.now() - started);
      this.metrics.transactions.inc({ name, outcome });
      if (attempts > 1) {
        this.metrics.transactionRetries.inc({ name }, attempts - 1);
        this.logger.warn(
          { transaction: name, attempts, outcome, elapsedMs },
          'Transaction retried after a write conflict',
        );
      } else {
        this.logger.debug(
          { transaction: name, outcome, elapsedMs },
          'Transaction finished',
        );
      }
    }
  }
}

export async function claim<T>(
  model: Model<T>,
  filter: Record<string, unknown>,
  session: Session,
  missing: string,
): Promise<void> {
  const { matchedCount } = await model.updateOne(
    filter,
    { $inc: { __v: 1 } },
    { session, timestamps: false },
  );
  if (matchedCount === 0) {
    throw new NotFoundException(missing);
  }
}
