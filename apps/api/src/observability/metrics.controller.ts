// SPDX-License-Identifier: AGPL-3.0-only
import {
  Controller,
  Get,
  Headers,
  NotFoundException,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Public } from '../common/auth-user.js';
import type { Env } from '../config/env.js';
import { Metrics } from './metrics.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

@Controller('metrics')
export class MetricsController {
  private readonly token: Buffer | null;

  constructor(
    private readonly metrics: Metrics,
    config: ConfigService<Env, true>,
  ) {
    const token = config.get('METRICS_TOKEN', { infer: true });
    this.token = token === null ? null : digest(token);
  }

  @Public()
  @SkipThrottle()
  @Get()
  async scrape(
    @Headers('authorization') authorization: string | undefined,
    @Res() res: Response,
  ) {
    if (!this.token) {
      throw new NotFoundException();
    }
    const presented = authorization?.startsWith('Bearer ')
      ? digest(authorization.slice('Bearer '.length))
      : null;
    if (!presented || !timingSafeEqual(presented, this.token)) {
      throw new UnauthorizedException();
    }
    res.type(this.metrics.registry.contentType);
    res.send(await this.metrics.registry.metrics());
  }
}
