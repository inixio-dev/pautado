// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable } from '@nestjs/common';
import {
  collectDefaultMetrics,
  Counter,
  Gauge,
  Histogram,
  Registry,
} from 'prom-client';

@Injectable()
export class Metrics {
  readonly registry = new Registry();

  readonly httpRequests = new Histogram({
    name: 'pautado_http_request_duration_seconds',
    help: 'HTTP requests by method, route and status code',
    labelNames: ['method', 'route', 'status'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [this.registry],
  });

  readonly transactions = new Counter({
    name: 'pautado_transactions_total',
    help: 'Database transactions by name and outcome',
    labelNames: ['name', 'outcome'] as const,
    registers: [this.registry],
  });

  readonly transactionRetries = new Counter({
    name: 'pautado_transaction_retries_total',
    help: 'Database transactions retried after a write conflict',
    labelNames: ['name'] as const,
    registers: [this.registry],
  });

  readonly imports = new Counter({
    name: 'pautado_subtitle_imports_total',
    help: 'Subtitle file imports by result',
    labelNames: ['result'] as const,
    registers: [this.registry],
  });

  readonly cueWrites = new Counter({
    name: 'pautado_cue_writes_total',
    help: 'Cue locks and saves by action and result',
    labelNames: ['action', 'result'] as const,
    registers: [this.registry],
  });

  readonly invitations = new Counter({
    name: 'pautado_invitations_accepted_total',
    help: 'Accepted invitations by how the person joined',
    labelNames: ['via'] as const,
    registers: [this.registry],
  });

  readonly realtimeConnections = new Gauge({
    name: 'pautado_realtime_connections',
    help: 'Open realtime connections',
    registers: [this.registry],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registry, prefix: 'pautado_' });
  }
}
