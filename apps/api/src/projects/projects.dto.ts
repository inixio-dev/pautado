// SPDX-License-Identifier: AGPL-3.0-only
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PROJECT_ROLES } from '../common/roles.js';
import type { ProjectRole } from '../common/roles.js';

export class QcRulesDto {
  @IsOptional() @IsInt() @Min(1) @Max(100) maxCps?: number;
  @IsOptional() @IsInt() @Min(1) @Max(200) maxCpl?: number;
  @IsOptional() @IsInt() @Min(1) @Max(10) maxLines?: number;
  @IsOptional() @IsInt() @Min(0) minDurationMs?: number;
  @IsOptional() @IsInt() @Min(1) maxDurationMs?: number;
  @IsOptional() @IsInt() @Min(0) minGapMs?: number;
}

export class CreateProjectDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => QcRulesDto)
  qcRules?: QcRulesDto;
}

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => QcRulesDto)
  qcRules?: QcRulesDto;
}

export class AddMemberDto {
  @IsEmail()
  email: string;

  @IsIn(PROJECT_ROLES)
  role: ProjectRole;
}

export class UpdateMemberDto {
  @IsIn(PROJECT_ROLES)
  role: ProjectRole;
}
