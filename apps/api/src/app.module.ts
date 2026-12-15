// SPDX-License-Identifier: AGPL-3.0-only
import {
  Controller,
  Get,
  Module,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { InjectConnection, MongooseModule } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import {
  SkipThrottle,
  ThrottlerGuard,
  ThrottlerModule,
} from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module.js';
import { Public } from './common/auth-user.js';
import { validateEnv } from './config/env.js';
import type { Env } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { AccessEventsModule } from './common/access-events.js';
import { MailModule } from './mail/mail.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { InstanceController } from './instance/instance.controller.js';
import { InvitationsModule } from './invitations/invitations.module.js';
import { MediaModule } from './media/media.module.js';
import { ObservabilityModule } from './observability/observability.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { TranslationsModule } from './translations/translations.module.js';

@Controller('health')
class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Public()
  @SkipThrottle()
  @Get()
  async check() {
    try {
      await this.connection.db?.admin().ping();
    } catch {
      throw new ServiceUnavailableException({ status: 'database unavailable' });
    }
    return { status: 'ok' };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      validate: validateEnv,
      cache: true,
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
      }),
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 600 }]),
    ObservabilityModule,
    MailModule,
    AccessEventsModule,
    ReportsModule,
    DatabaseModule,
    AuthModule,
    ProjectsModule,
    InvitationsModule,
    MediaModule,
    TranslationsModule,
    RealtimeModule,
  ],
  controllers: [HealthController, InstanceController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
