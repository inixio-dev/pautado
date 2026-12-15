// SPDX-License-Identifier: AGPL-3.0-only
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { CollaborationGateway } from './collaboration.gateway.js';

@Module({
  imports: [AuthModule, ProjectsModule],
  providers: [CollaborationGateway],
  exports: [CollaborationGateway],
})
export class RealtimeModule {}
