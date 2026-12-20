// SPDX-License-Identifier: AGPL-3.0-only
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { createCipheriv, randomBytes } from 'node:crypto';
import type { Response } from 'express';
import { CurrentUser, Public } from '../common/auth-user.js';
import type { AuthUser } from '../common/auth-user.js';
import type { Env } from '../config/env.js';
import {
  ChangePasswordDto,
  DeleteAccountDto,
  LoginDto,
  RegisterDto,
  RequestPasswordResetDto,
  ResetPasswordDto,
  UpdateProfileDto,
} from './auth.dto.js';
import { AccountService } from './account.service.js';
import { AuthService } from './auth.service.js';
import { PersonalDataService } from './personal-data.service.js';
import { SESSION_COOKIE, sessionCookieOptions } from './session-cookie.js';

const AUTH_LIMIT = { default: { limit: 10, ttl: 60_000 } };
const RESET_LIMIT = { default: { limit: 5, ttl: 15 * 60_000 } };
const EXPORT_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  private readonly cookieEncryptionKey: Buffer;
  private readonly secureCookie: boolean;

  constructor(
    private readonly auth: AuthService,
    private readonly account: AccountService,
    private readonly personalData: PersonalDataService,
    config: ConfigService<Env, true>,
  ) {
    this.secureCookie =
      config.get('PUBLIC_URL', { infer: true })?.startsWith('https://') ??
      false;
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.withCookie(res, await this.auth.register(dto));
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.withCookie(res, await this.auth.login(dto));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    this.clearCookie(res);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.profile(user.id);
  }

  /** A copy of everything this instance keeps about the signed-in person. */
  @Get('me/export')
  @Throttle(EXPORT_LIMIT)
  async exportData(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.personalData.export(user.id);
    const day = data.exportedAt.slice(0, 10);
    res.attachment(`pautado-personal-data-${day}.json`);
    res.setHeader('Cache-Control', 'no-store');
    return data;
  }

  @Patch('me')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.account.updateProfile(user, dto.displayName);
  }

  @Delete('me')
  @Throttle(AUTH_LIMIT)
  async deleteAccount(
    @CurrentUser() user: AuthUser,
    @Body() dto: DeleteAccountDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.account.deleteOwnAccount(user, dto.password);
    this.clearCookie(res);
    return result;
  }

  @Post('password')
  @HttpCode(200)
  @Throttle(AUTH_LIMIT)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.withCookie(
      res,
      await this.account.changePassword(
        user,
        dto.currentPassword,
        dto.newPassword,
      ),
    );
  }

  @Post('sessions/revoke')
  @HttpCode(204)
  async revokeSessions(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.account.revokeSessions(user);
    this.clearCookie(res);
  }

  @Public()
  @Throttle(RESET_LIMIT)
  @Post('password-reset')
  @HttpCode(202)
  async requestPasswordReset(@Body() dto: RequestPasswordResetDto) {
    await this.account.requestPasswordReset(dto.email, dto.language);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('password-reset/confirm')
  @HttpCode(200)
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.withCookie(
      res,
      await this.account.resetPassword(dto.token, dto.password),
    );
  }

  private clearCookie(res: Response) {
    const { maxAge: _maxAge, ...options } = sessionCookieOptions(
      this.secureCookie,
      0,
    );
    res.clearCookie(SESSION_COOKIE, options);
  }

  private encryptCookieValue(value: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.cookieEncryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ciphertext]).toString('base64url');
  }

  private withCookie<T extends { accessToken: string; expiresIn: number }>(
    res: Response,
    session: T,
  ): T {
    res.cookie(
      SESSION_COOKIE,
      this.encryptCookieValue(session.accessToken),
      sessionCookieOptions(this.secureCookie, session.expiresIn),
    );
    return session;
  }
}
