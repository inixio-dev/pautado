// SPDX-License-Identifier: AGPL-3.0-only
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MAIL_LANGUAGES } from '../mail/templates.js';
import type { MailLanguage } from '../mail/templates.js';

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  displayName: string;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  inviteToken?: string;
}

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MaxLength(200)
  password: string;
}

export class UpdateProfileDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  displayName: string;
}

export class ChangePasswordDto {
  @IsString()
  @MaxLength(200)
  currentPassword: string;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  newPassword: string;
}

export class RequestPasswordResetDto {
  @IsEmail()
  email: string;

  @IsOptional()
  @IsIn(MAIL_LANGUAGES)
  language?: MailLanguage;
}

export class ResetPasswordDto {
  @IsString()
  @MaxLength(64)
  token: string;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  password: string;
}

export class DeleteAccountDto {
  @IsString()
  @MaxLength(200)
  password: string;
}
