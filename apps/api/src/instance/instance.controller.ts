// SPDX-License-Identifier: AGPL-3.0-only
import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth/auth.service.js';
import { Public } from '../common/auth-user.js';
import { DEFAULT_SOURCE_CODE_URL } from '../config/env.js';
import type { Env } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { VERSION } from '../version.js';

export function sourceCodeUrl(base: string, version: string) {
  return base === DEFAULT_SOURCE_CODE_URL && /^\d+\.\d+\.\d+/.test(version)
    ? `${base}/tree/v${version}`
    : base;
}

@Controller('instance')
export class InstanceController {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly mail: MailService,
    private readonly auth: AuthService,
  ) {}

  @Public()
  @Get()
  async describe() {
    const get = <K extends keyof Env>(key: K) =>
      this.config.get(key, { infer: true }) as Env[K];
    return {
      publicUrl: get('PUBLIC_URL'),
      operator: get('INSTANCE_OPERATOR'),
      contactEmail: get('INSTANCE_CONTACT_EMAIL'),
      legalNotice: get('INSTANCE_LEGAL_NOTICE'),
      dataLocation: get('INSTANCE_DATA_LOCATION'),
      registrationOpen: await this.auth.registrationOpen(),
      passwordReset: this.mail.enabled,
      version: VERSION,
      sourceCodeUrl: sourceCodeUrl(get('SOURCE_CODE_URL'), VERSION),
    };
  }
}
