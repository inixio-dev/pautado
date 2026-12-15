// SPDX-License-Identifier: AGPL-3.0-only
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PROJECT_ROLES } from '../common/roles.js';
import type { ProjectRole } from '../common/roles.js';

export class CreateInvitationDto {
  @IsIn(PROJECT_ROLES)
  role: ProjectRole;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  expiresInDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxUses?: number;
}
