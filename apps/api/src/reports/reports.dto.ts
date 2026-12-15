// SPDX-License-Identifier: AGPL-3.0-only
import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { REPORT_REASONS } from '../database/schemas.js';
import type { ReportReason } from '../database/schemas.js';

export class CreateReportDto {
  @IsIn(REPORT_REASONS)
  reason: ReportReason;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  location: string;

  @IsString()
  @MinLength(10)
  @MaxLength(10_000)
  details: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  reporterName: string;

  @IsEmail()
  reporterEmail: string;
}
