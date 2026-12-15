// SPDX-License-Identifier: AGPL-3.0-only
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth-user.js';
import {
  hashSecretToken,
  isSecretToken,
  newSecretToken,
} from '../common/secret-token.js';
import {
  Cue,
  Invitation,
  PasswordReset,
  Project,
  User,
} from '../database/schemas.js';
import { Transactions } from '../database/transactions.js';
import type { Session } from '../database/transactions.js';
import { AccessEvents } from '../common/access-events.js';
import { MailService } from '../mail/mail.service.js';
import { passwordResetMail } from '../mail/templates.js';
import type { MailLanguage } from '../mail/templates.js';
import { ProjectsService } from '../projects/projects.service.js';
import { AuthService } from './auth.service.js';
import { hashPassword, verifyPassword } from './password.js';

export const RESET_MINUTES = 60;
const RESET_COOLDOWN_MS = 60_000;
export const DELETED_USER_NAME = 'Deleted account';

export interface BlockingProject {
  id: string;
  name: string;
}

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Project.name) private readonly projects: Model<Project>,
    @InjectModel(Cue.name) private readonly cues: Model<Cue>,
    @InjectModel(Invitation.name)
    private readonly invitations: Model<Invitation>,
    @InjectModel(PasswordReset.name)
    private readonly resets: Model<PasswordReset>,
    private readonly auth: AuthService,
    private readonly projectsService: ProjectsService,
    private readonly transactions: Transactions,
    private readonly mail: MailService,
    private readonly accessEvents: AccessEvents,
  ) {}

  async updateProfile(user: AuthUser, displayName: string) {
    const updated = await this.users.findByIdAndUpdate(
      user.id,
      { $set: { displayName } },
      { new: true },
    );
    if (!updated) {
      throw new UnauthorizedException();
    }
    return this.auth.profile(user.id);
  }

  async changePassword(
    user: AuthUser,
    currentPassword: string,
    newPassword: string,
  ) {
    await this.checkPassword(user.id, currentPassword);
    const updated = await this.setPassword(
      new Types.ObjectId(user.id),
      newPassword,
    );
    this.logger.log({ userId: user.id }, 'Password changed');
    return this.auth.issueToken(updated);
  }

  async revokeSessions(user: AuthUser) {
    await this.users.updateOne({ _id: user.id }, { $inc: { tokenVersion: 1 } });
    this.accessEvents.sessionsRevoked(user.id);
    this.logger.log({ userId: user.id }, 'Signed out everywhere');
  }

  async requestPasswordReset(email: string, language: MailLanguage = 'en') {
    if (!this.mail.enabled) {
      throw new ServiceUnavailableException(
        'Password recovery is not available on this server',
      );
    }
    const user = await this.users.findOne({ email: email.toLowerCase() });
    if (!user || user.disabledAt) {
      return;
    }
    const recent = await this.resets.exists({
      user: user._id,
      createdAt: { $gt: new Date(Date.now() - RESET_COOLDOWN_MS) },
    });
    if (recent) {
      return;
    }
    const link = await this.createResetLink(user._id);
    try {
      await this.mail.send({
        to: user.email,
        ...passwordResetMail(language, user.displayName, link, RESET_MINUTES),
      });
    } catch (error) {
      await this.resets.deleteMany({ user: user._id });
      this.logger.error(
        { userId: user.id as string, err: error },
        'Password reset email failed',
      );
      throw new ServiceUnavailableException(
        'The email could not be sent. Try again later.',
      );
    }
    this.logger.log({ userId: user.id as string }, 'Password reset requested');
  }

  async createResetLink(userId: Types.ObjectId): Promise<string> {
    const token = newSecretToken();
    await this.resets.deleteMany({ user: userId });
    await this.resets.create({
      user: userId,
      tokenHash: hashSecretToken(token),
      expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
    });
    return `${this.mail.publicUrl}/reset-password?token=${token}`;
  }

  async setDisabled(userId: Types.ObjectId, disabled: boolean) {
    const user = await this.users.findByIdAndUpdate(
      userId,
      disabled
        ? { $set: { disabledAt: new Date() }, $inc: { tokenVersion: 1 } }
        : { $set: { disabledAt: null } },
      { new: true },
    );
    if (!user) {
      throw new NotFoundException('Account not found');
    }
    if (disabled) {
      this.accessEvents.sessionsRevoked(userId.toString());
    }
    this.logger.log(
      { userId: userId.toString() },
      disabled ? 'Account disabled' : 'Account enabled',
    );
  }

  async resetPassword(token: string, password: string) {
    const invalid = new NotFoundException(
      'This password reset link is not valid or has expired',
    );
    if (!isSecretToken(token)) {
      throw invalid;
    }
    const reset = await this.resets.findOneAndDelete({
      tokenHash: hashSecretToken(token),
      expiresAt: { $gt: new Date() },
    });
    if (!reset) {
      throw invalid;
    }
    await this.resets.deleteMany({ user: reset.user });
    const user = await this.users.findById(reset.user).select('disabledAt');
    if (!user || user.disabledAt) {
      throw invalid;
    }
    const updated = await this.setPassword(reset.user, password);
    this.logger.log({ userId: updated.id }, 'Password reset');
    return this.auth.issueToken(updated);
  }

  async deleteOwnAccount(user: AuthUser, password: string) {
    await this.checkPassword(user.id, password);
    return this.deleteAccount(new Types.ObjectId(user.id));
  }

  async blockingProjects(
    userId: Types.ObjectId,
    session?: Session,
  ): Promise<BlockingProject[]> {
    const projects = await this.projects
      .find({ 'members.user': userId })
      .select('name members')
      .session(session ?? null)
      .lean();
    return projects
      .filter((p) => {
        const owners = p.members.filter((m) => m.role === 'owner');
        return (
          owners.length === 1 &&
          owners[0].user.equals(userId) &&
          p.members.length > 1
        );
      })
      .map((p) => ({ id: p._id.toString(), name: p.name }));
  }

  async deleteAccount(userId: Types.ObjectId) {
    const result = await this.transactions.run(
      'account.delete',
      async (session) => {
        const blocking = await this.blockingProjects(userId, session);
        if (blocking.length > 0) {
          throw new ConflictException({
            message:
              'Make someone else an owner of these projects, or delete them, before deleting the account',
            projects: blocking,
          });
        }
        return this.purgeAccount(session, userId);
      },
    );
    this.accessEvents.sessionsRevoked(userId.toString());
    this.logger.log(
      { userId: userId.toString(), ...result },
      'Account deleted',
    );
    return result;
  }

  private async purgeAccount(session: Session, userId: Types.ObjectId) {
    const user = await this.users.findOneAndDelete(
      { _id: userId },
      { session },
    );
    if (!user) {
      throw new NotFoundException('Account not found');
    }
    const soleProjects = await this.projects
      .find({ members: { $size: 1 }, 'members.user': userId })
      .select('_id')
      .session(session)
      .lean();
    const soleIds = soleProjects.map((p) => p._id);
    if (soleIds.length > 0) {
      await this.projectsService.purgeWithin(session, soleIds);
    }
    const left = await this.projects.updateMany(
      { 'members.user': userId },
      { $pull: { members: { user: userId } }, $inc: { __v: 1 } },
      { session },
    );
    await this.cues.updateMany(
      { 'lastEditedBy.user': userId },
      { $set: { 'lastEditedBy.name': DELETED_USER_NAME } },
      { session, timestamps: false },
    );
    await this.cues.updateMany(
      { 'lock.user': userId },
      { $set: { lock: null } },
      { session, timestamps: false },
    );
    await this.invitations.updateMany(
      { 'createdBy.user': userId },
      { $set: { 'createdBy.name': DELETED_USER_NAME } },
      { session, timestamps: false },
    );
    await this.resets.deleteMany({ user: userId }, { session });
    return {
      deletedProjects: soleIds.length,
      leftProjects: left.modifiedCount,
    };
  }

  private async checkPassword(userId: string, password: string) {
    const user = await this.users.findById(userId).select('+passwordHash');
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new ForbiddenException('Wrong password');
    }
  }

  private async setPassword(userId: Types.ObjectId, password: string) {
    const user = await this.users.findByIdAndUpdate(
      userId,
      {
        $set: { passwordHash: await hashPassword(password) },
        $inc: { tokenVersion: 1 },
      },
      { new: true },
    );
    if (!user) {
      throw new UnauthorizedException();
    }
    this.accessEvents.sessionsRevoked(user.id as string);
    return {
      id: user.id as string,
      name: user.displayName,
      version: user.tokenVersion,
    };
  }
}
