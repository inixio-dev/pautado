// SPDX-License-Identifier: AGPL-3.0-only
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './setup.js';

const app = await NestFactory.create(AppModule, { bufferLogs: true });
const config = configureApp(app);
await app.listen(config.get('PORT', { infer: true }));
