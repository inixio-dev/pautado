// SPDX-License-Identifier: AGPL-3.0-only
import {
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateMediaDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  group?: string;

  @IsOptional()
  @IsInt()
  order?: number;
}

export class UpdateMediaDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  group?: string;

  @IsOptional()
  @IsInt()
  order?: number;
}
