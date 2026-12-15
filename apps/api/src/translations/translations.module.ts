// SPDX-License-Identifier: AGPL-3.0-only
import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { CuesController } from './cues.controller.js';
import { CuesService } from './cues.service.js';
import { TranslationAccessService } from './translation-access.service.js';
import { TranslationsController } from './translations.controller.js';
import { TranslationsService } from './translations.service.js';

@Module({
  imports: [ProjectsModule, RealtimeModule],
  controllers: [TranslationsController, CuesController],
  providers: [TranslationsService, CuesService, TranslationAccessService],
})
export class TranslationsModule {}
