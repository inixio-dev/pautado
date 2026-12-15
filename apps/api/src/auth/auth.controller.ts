// SPDX-License-Identifier: AGPL-3.0-only
import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser, Public } from '../common/auth-user.js';
import type { AuthUser } from '../common/auth-user.js';
import type { Env } from '../config/env.js';
import { LoginDto, RegisterDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';
import { SESSION_COOKIE, sessionCookieOptions } from './session-cookie.js';

const AUTH_LIMIT = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  private readonly secureCookie: boolean;

  constructor(
    private readonly auth: AuthService,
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
    const { maxAge: _maxAge, ...options } = sessionCookieOptions(
      this.secureCookie,
      0,
    );
    res.clearCookie(SESSION_COOKIE, options);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.profile(user.id);
  }

  private withCookie<T extends { accessToken: string; expiresIn: number }>(
    res: Response,
    session: T,
  ): T {
    res.cookie(
      SESSION_COOKIE,
      session.accessToken,
      sessionCookieOptions(this.secureCookie, session.expiresIn),
    );
    return session;
  }
}
