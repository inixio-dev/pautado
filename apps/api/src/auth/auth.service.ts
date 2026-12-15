// SPDX-License-Identifier: AGPL-3.0-only
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type { AuthUser, JwtPayload } from '../common/auth-user.js';
import type { Env } from '../config/env.js';
import { User } from '../database/schemas.js';
import { LoginDto, RegisterDto } from './auth.dto.js';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password.js';

const DUPLICATE_KEY = 11000;

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async register(dto: RegisterDto) {
    const allowed =
      this.config.get('ALLOW_REGISTRATION', { infer: true }) ||
      (await this.users.estimatedDocumentCount()) === 0;
    if (!allowed) {
      throw new ForbiddenException('Registration is closed on this server');
    }
    try {
      const user = await this.users.create({
        email: dto.email,
        displayName: dto.displayName,
        passwordHash: await hashPassword(dto.password),
      });
      return this.issueToken({ id: user.id as string, name: user.displayName });
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY) {
        throw new ConflictException('That email is already registered');
      }
      throw error;
    }
  }

  async login(dto: LoginDto) {
    const user = await this.users
      .findOne({ email: dto.email.toLowerCase() })
      .select('+passwordHash');
    const valid = await verifyPassword(
      dto.password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user || !valid) {
      throw new UnauthorizedException('Wrong email or password');
    }
    return this.issueToken({ id: user.id as string, name: user.displayName });
  }

  async profile(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    return {
      id: user.id as string,
      email: user.email,
      displayName: user.displayName,
    };
  }

  async verify(token: string): Promise<AuthUser> {
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token);
      return { id: payload.sub, name: payload.name };
    } catch {
      throw new UnauthorizedException();
    }
  }

  private async issueToken(user: AuthUser) {
    const payload: JwtPayload = { sub: user.id, name: user.name };
    return {
      accessToken: await this.jwt.signAsync(payload),
      expiresIn: this.config.get('JWT_EXPIRES_IN_SECONDS', { infer: true }),
      user,
    };
  }
}
