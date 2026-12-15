// SPDX-License-Identifier: AGPL-3.0-only
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC } from '../common/auth-user.js';
import type { AuthenticatedRequest } from '../common/auth-user.js';
import { AuthService } from './auth.service.js';
import {
  bearerToken,
  CSRF_HEADER,
  readCookie,
  SAFE_METHODS,
  SESSION_COOKIE,
} from './session-cookie.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return true;
    }
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    const bearer = bearerToken(request.headers);
    const cookie = bearer ? null : readCookie(request.headers, SESSION_COOKIE);
    const unsafe = !SAFE_METHODS.has(request.method);
    if (
      unsafe &&
      (cookie !== null || (isPublic && bearer === null)) &&
      request.headers[CSRF_HEADER] !== '1'
    ) {
      throw new ForbiddenException(
        `Send the ${CSRF_HEADER}: 1 header with this request`,
      );
    }
    if (isPublic) {
      return true;
    }
    const token = bearer ?? cookie;
    if (!token) {
      throw new UnauthorizedException();
    }
    request.user = await this.auth.verify(token);
    return true;
  }
}
