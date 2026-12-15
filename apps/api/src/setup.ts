// SPDX-License-Identifier: AGPL-3.0-only
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { allowedOrigins } from './config/env.js';
import type { Env } from './config/env.js';
import { ConfiguredIoAdapter } from './realtime/configured-io.adapter.js';

export function configureApp(app: INestApplication) {
  app.useLogger(app.get(Logger));
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const trustProxy = config.get('TRUST_PROXY', { infer: true });
  if (trustProxy !== false) {
    (app as NestExpressApplication).set('trust proxy', trustProxy);
  }
  (app as NestExpressApplication).disable('x-powered-by');
  const origins = allowedOrigins({
    CORS_ORIGINS: config.get('CORS_ORIGINS', { infer: true }),
    PUBLIC_URL: config.get('PUBLIC_URL', { infer: true }),
  });
  const corsOrigins = config.get('CORS_ORIGINS', { infer: true });
  if (corsOrigins.length > 0) {
    app.enableCors({ origin: corsOrigins, credentials: true });
  }
  app.useWebSocketAdapter(new ConfiguredIoAdapter(app, origins));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks();
  return config;
}
