// SPDX-License-Identifier: AGPL-3.0-only
import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/auth-user.js';
import { CreateReportDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @Post()
  create(@Body() dto: CreateReportDto) {
    return this.reports.create(dto);
  }
}
