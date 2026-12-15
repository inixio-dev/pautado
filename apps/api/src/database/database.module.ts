// SPDX-License-Identifier: AGPL-3.0-only
import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Cue,
  CueSchema,
  Media,
  MediaSchema,
  Project,
  ProjectSchema,
  Translation,
  TranslationSchema,
  User,
  UserSchema,
} from './schemas.js';

const models = MongooseModule.forFeature([
  { name: User.name, schema: UserSchema },
  { name: Project.name, schema: ProjectSchema },
  { name: Media.name, schema: MediaSchema },
  { name: Translation.name, schema: TranslationSchema },
  { name: Cue.name, schema: CueSchema },
]);

@Global()
@Module({
  imports: [models],
  exports: [models],
})
export class DatabaseModule {}
