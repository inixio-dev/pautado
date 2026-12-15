// SPDX-License-Identifier: AGPL-3.0-only
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type { AuthUser, JwtPayload } from '../common/auth-user.js';
import type { Env } from '../config/env.js';
import { User } from '../database/schemas.js';
import { Transactions } from '../database/transactions.js';
import type { Session } from '../database/transactions.js';
import { Metrics } from '../observability/metrics.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { LoginDto, RegisterDto } from './auth.dto.js';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password.js';

const DUPLICATE_KEY = 11000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly invitations: InvitationsService,
    private readonly transactions: Transactions,
    private readonly metrics: Metrics,
  ) {}

  async register(dto: RegisterDto) {
    if (dto.inviteToken !== undefined) {
      return this.registerInvited(dto, dto.inviteToken);
    }
    const allowed =
      this.config.get('ALLOW_REGISTRATION', { infer: true }) ||
      (await this.users.estimatedDocumentCount()) === 0;
    if (!allowed) {
      throw new ForbiddenException('Registration is closed on this server');
    }
    const user = await this.transactions.run('auth.register', (session) =>
      this.createUser(dto, session),
    );
    this.logger.log({ userId: user.id }, 'Account created');
    return this.issueToken(user);
  }

  private async registerInvited(dto: RegisterDto, token: string) {
    const { user, projectId, role } = await this.transactions.run(
      'auth.register-invited',
      async (session) => {
        const user = await this.createUser(dto, session);
        const { project, joined } = await this.invitations.acceptWithin(
          session,
          user,
          token,
        );
        return { user, projectId: project.id as string, role: joined };
      },
    );
    this.metrics.invitations.inc({ via: 'signup' });
    this.logger.log(
      { userId: user.id, projectId, role },
      'Account created from an invitation',
    );
    return { ...(await this.issueToken(user)), projectId };
  }

  private async createUser(
    dto: RegisterDto,
    session: Session,
  ): Promise<AuthUser> {
    try {
      const [user] = await this.users.create(
        [
          {
            email: dto.email,
            displayName: dto.displayName,
            passwordHash: await hashPassword(dto.password),
          },
        ],
        { session },
      );
      return { id: user.id as string, name: user.displayName };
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
