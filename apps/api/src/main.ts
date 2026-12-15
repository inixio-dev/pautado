// SPDX-License-Identifier: AGPL-3.0-only
import { NestFactory } from '@nestjs/core';
import { runAdminCommand } from './admin/admin-cli.js';
import { AppModule } from './app.module.js';
import { configureApp } from './setup.js';

if (process.argv[2] === 'admin') {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const code = await runAdminCommand(app, process.argv.slice(3), (line) =>
    process.stdout.write(`${line}\n`),
  );
  await app.close();
  process.exit(code);
} else {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = configureApp(app);
  await app.listen(config.get('PORT', { infer: true }));
}
