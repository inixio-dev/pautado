// SPDX-License-Identifier: AGPL-3.0-only
import { Global, Module } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AuthenticatedRequest } from '../common/auth-user.js';
import type { Env } from '../config/env.js';
import { Metrics } from './metrics.js';
import { MetricsController } from './metrics.controller.js';

const REQUEST_ID = /^[\w.:-]{1,128}$/;

export function requestId(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming === 'string' && REQUEST_ID.test(incoming)
      ? incoming
      : randomUUID();
  res.setHeader('x-request-id', id);
  return id;
}

@Global()
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL', { infer: true }),
          genReqId: requestId,
          formatters: {
            level: (label: string) => ({ level: label }),
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'res.headers["set-cookie"]',
            ],
            censor: '[redacted]',
          },
          customProps: (req: IncomingMessage) => ({
            userId: (req as AuthenticatedRequest).user?.id,
          }),
          customLogLevel: (_req, res, error) =>
            error || res.statusCode >= 500
              ? 'error'
              : res.statusCode >= 400
                ? 'warn'
                : 'info',
          autoLogging: {
            ignore: (req: IncomingMessage) =>
              req.url === '/health' || req.url === '/metrics',
          },
          serializers: {
            req: (req: { id: string; method: string; url: string }) => ({
              id: req.id,
              method: req.method,
              url: redactUrl(req.url),
            }),
            res: (res: { statusCode: number }) => ({
              statusCode: res.statusCode,
            }),
          },
          ...(config.get('LOG_FORMAT', { infer: true }) === 'pretty'
            ? {
                transport: {
                  target: 'pino-pretty',
                  options: { singleLine: true },
                },
              }
            : {}),
        },
      }),
    }),
  ],
  controllers: [MetricsController],
  providers: [Metrics],
  exports: [Metrics],
})
export class ObservabilityModule implements NestModule {
  constructor(private readonly metrics: Metrics) {}

  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        const stop = this.metrics.httpRequests.startTimer();
        res.on('finish', () => {
          const route = req.route as { path?: string } | undefined;
          stop({
            method: req.method,
            route: route?.path ? `${req.baseUrl}${route.path}` : 'unmatched',
            status: String(res.statusCode),
          });
        });
        next();
      })
      .forRoutes('*path');
  }
}

export function redactUrl(url: string): string {
  return url.replace(/(\/invitations\/)[^/?#]+/g, '$1[redacted]');
}
