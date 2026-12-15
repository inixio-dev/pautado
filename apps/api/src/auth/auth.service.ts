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
import { isValidObjectId, Model } from 'mongoose';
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

export interface SessionUser extends AuthUser {
  version: number;
}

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

  /** Open when the settings allow it, and always on a new server so its first account can be made. */
  async registrationOpen(): Promise<boolean> {
    return (
      this.config.get('ALLOW_REGISTRATION', { infer: true }) ||
      (await this.users.estimatedDocumentCount()) === 0
    );
  }

  async register(dto: RegisterDto) {
    if (dto.inviteToken !== undefined) {
      return this.registerInvited(dto, dto.inviteToken);
    }
    if (!(await this.registrationOpen())) {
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
  ): Promise<SessionUser> {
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
      return { id: user.id as string, name: user.displayName, version: 0 };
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
    if (!user || !valid || user.disabledAt) {
      throw new UnauthorizedException('Wrong email or password');
    }
    return this.issueToken({
      id: user.id as string,
      name: user.displayName,
      version: user.tokenVersion,
    });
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
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException();
    }
    const user = isValidObjectId(payload.sub)
      ? await this.users
          .findById(payload.sub)
          .select('displayName tokenVersion disabledAt')
          .lean()
      : null;
    if (!user || user.disabledAt || user.tokenVersion !== (payload.v ?? 0)) {
      throw new UnauthorizedException();
    }
    return { id: payload.sub, name: user.displayName };
  }

  async issueToken(user: SessionUser) {
    const payload: JwtPayload = {
      sub: user.id,
      name: user.name,
      v: user.version,
    };
    return {
      accessToken: await this.jwt.signAsync(payload),
      expiresIn: this.config.get('JWT_EXPIRES_IN_SECONDS', { infer: true }),
      user: { id: user.id, name: user.name },
    };
  }
}
