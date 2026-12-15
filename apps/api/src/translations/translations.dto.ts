// SPDX-License-Identifier: AGPL-3.0-only
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { SUBTITLE_FORMATS } from '@pautado/subtitles';
import type { SubtitleFormat } from '@pautado/subtitles';
import { TRANSLATION_STATUSES } from '../common/roles.js';
import type { TranslationStatus } from '../common/roles.js';

const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const MAX_CUE_TEXT = 1000;

export class CreateTranslationDto {
  @Matches(LANGUAGE_TAG, {
    message: 'sourceLang must be a language tag such as en or es-419',
  })
  sourceLang: string;

  @Matches(LANGUAGE_TAG, {
    message: 'targetLang must be a language tag such as en or es-419',
  })
  targetLang: string;
}

export class SetStatusDto {
  @IsIn(TRANSLATION_STATUSES)
  status: TranslationStatus;
}

export class ImportQueryDto {
  @IsOptional()
  @IsIn(SUBTITLE_FORMATS)
  format?: SubtitleFormat;
}

export class ExportQueryDto {
  @IsOptional()
  @IsIn(SUBTITLE_FORMATS)
  format: SubtitleFormat = 'srt';

  @IsOptional()
  @IsIn(['text', 'source'])
  content: 'text' | 'source' = 'text';

  @IsOptional()
  @IsIn(['omit', 'keep'])
  emptyCues: 'omit' | 'keep' = 'omit';

  @IsOptional()
  @IsIn(['lf', 'crlf'])
  lineEnding: 'lf' | 'crlf' = 'lf';
}

export class QcQueryDto {
  @IsOptional()
  @IsIn(['text', 'source'])
  content: 'text' | 'source' = 'text';
}

export class CreateCueDto {
  @IsInt()
  @Min(0)
  start: number;

  @IsInt()
  @Min(0)
  end: number;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_CUE_TEXT)
  source?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_CUE_TEXT)
  text?: string;
}

export class UpdateCueDto {
  @IsInt()
  @Min(1)
  version: number;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_CUE_TEXT)
  text?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  start?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  end?: number;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_CUE_TEXT)
  source?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === true || value === 'true')
  release?: boolean;
}
