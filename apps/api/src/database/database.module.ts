// SPDX-License-Identifier: AGPL-3.0-only
import { Global, Module } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection, MongooseModule } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import {
  ContentReport,
  ContentReportSchema,
  Cue,
  CueSchema,
  PasswordReset,
  PasswordResetSchema,
  Invitation,
  InvitationSchema,
  Media,
  MediaSchema,
  Project,
  ProjectSchema,
  Translation,
  TranslationSchema,
  User,
  UserSchema,
} from './schemas.js';
import { runMigrations } from './migrations.js';
import { Transactions } from './transactions.js';

const models = MongooseModule.forFeature([
  { name: User.name, schema: UserSchema },
  { name: Project.name, schema: ProjectSchema },
  { name: Media.name, schema: MediaSchema },
  { name: Translation.name, schema: TranslationSchema },
  { name: Cue.name, schema: CueSchema },
  { name: Invitation.name, schema: InvitationSchema },
  { name: PasswordReset.name, schema: PasswordResetSchema },
  { name: ContentReport.name, schema: ContentReportSchema },
]);

export const REPLICA_SET_REQUIRED =
  'MongoDB must run as a replica set (a single node is enough) because Pautado uses transactions. See the README.';

@Global()
@Module({
  imports: [models],
  providers: [Transactions],
  exports: [models, Transactions],
})
export class DatabaseModule implements OnApplicationBootstrap {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap() {
    const hello = await this.connection.db?.admin().command({ hello: 1 });
    if (!hello?.setName) {
      throw new Error(REPLICA_SET_REQUIRED);
    }
    await runMigrations(this.connection);
  }
}
