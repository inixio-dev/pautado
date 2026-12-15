// SPDX-License-Identifier: AGPL-3.0-only
import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';

@Module({
  imports: [ProjectsModule],
  controllers: [MediaController],
  providers: [MediaService],
})
export class MediaModule {}
