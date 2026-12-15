// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth-user.js';
import type { ProjectRole } from '../common/roles.js';
import { Invitation, Project } from '../database/schemas.js';
import type {
  InvitationDocument,
  ProjectDocument,
} from '../database/schemas.js';
import { claim, Transactions } from '../database/transactions.js';
import type { Session } from '../database/transactions.js';
import { Metrics } from '../observability/metrics.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import {
  hashInvitationToken,
  isInvitationToken,
  newInvitationToken,
} from './invitation-token.js';
import { CreateInvitationDto } from './invitations.dto.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_EXPIRY_DAYS = 7;
const INVALID = 'This invitation is not valid or has expired';

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(
    @InjectModel(Invitation.name)
    private readonly invitations: Model<Invitation>,
    @InjectModel(Project.name) private readonly projects: Model<Project>,
    private readonly access: ProjectAccessService,
    private readonly projectsService: ProjectsService,
    private readonly transactions: Transactions,
    private readonly metrics: Metrics,
  ) {}

  async create(
    user: AuthUser,
    projectId: Types.ObjectId,
    dto: CreateInvitationDto,
  ) {
    await this.access.require(projectId, user.id, 'owner');
    const token = newInvitationToken();
    const invitation = await this.transactions.run(
      'invitation.create',
      async (session) => {
        await claim(
          this.projects,
          { _id: projectId },
          session,
          'Project not found',
        );
        const [created] = await this.invitations.create(
          [
            {
              project: projectId,
              tokenHash: hashInvitationToken(token),
              role: dto.role,
              createdBy: { user: new Types.ObjectId(user.id), name: user.name },
              expiresAt: new Date(
                Date.now() +
                  (dto.expiresInDays ?? DEFAULT_EXPIRY_DAYS) * DAY_MS,
              ),
              maxUses: dto.maxUses ?? null,
            },
          ],
          { session },
        );
        return created;
      },
    );
    this.logger.log(
      {
        projectId: projectId.toString(),
        userId: user.id,
        invitationId: invitation.id as string,
        role: dto.role,
      },
      'Invitation created',
    );
    return { ...this.present(invitation), token };
  }

  async list(user: AuthUser, projectId: Types.ObjectId) {
    await this.access.require(projectId, user.id, 'owner');
    const invitations = await this.invitations
      .find({ project: projectId, ...this.usable() })
      .sort({ createdAt: -1 });
    return invitations.map((invitation) => this.present(invitation));
  }

  async revoke(
    user: AuthUser,
    projectId: Types.ObjectId,
    invitationId: Types.ObjectId,
  ) {
    await this.access.require(projectId, user.id, 'owner');
    const { deletedCount } = await this.invitations.deleteOne({
      _id: invitationId,
      project: projectId,
    });
    if (deletedCount === 0) {
      throw new NotFoundException('Invitation not found');
    }
  }

  async preview(token: string) {
    const invitation = await this.findUsable(token);
    const project = await this.projects.findById(invitation.project);
    if (!project) {
      throw new NotFoundException(INVALID);
    }
    return {
      projectName: project.name,
      role: invitation.role,
      invitedBy: invitation.createdBy.name,
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  async accept(user: AuthUser, token: string) {
    const { project, joined } = await this.transactions.run(
      'invitation.accept',
      (session) => this.acceptWithin(session, user, token),
    );
    if (joined) {
      this.metrics.invitations.inc({ via: 'existing_account' });
      this.logger.log(
        { projectId: project.id as string, userId: user.id, role: joined },
        'Invitation accepted',
      );
    }
    return this.projectsService.present(project);
  }

  async acceptWithin(
    session: Session,
    user: AuthUser,
    token: string,
  ): Promise<{ project: ProjectDocument; joined: ProjectRole | null }> {
    const invitation = await this.findUsable(token, session);
    const member = new Types.ObjectId(user.id);
    const existing = await this.projects
      .findById(invitation.project)
      .session(session);
    if (!existing) {
      throw new NotFoundException(INVALID);
    }
    if (existing.members.some((m) => m.user.equals(member))) {
      return { project: existing, joined: null };
    }
    const claimed = await this.invitations.updateOne(
      { _id: invitation._id, ...this.usable() },
      { $inc: { uses: 1 } },
      { session },
    );
    if (claimed.modifiedCount === 0) {
      throw new NotFoundException(INVALID);
    }
    const project = await this.projects.findOneAndUpdate(
      { _id: existing._id, 'members.user': { $ne: member } },
      {
        $push: { members: { user: member, role: invitation.role } },
        $inc: { __v: 1 },
      },
      { session, returnDocument: 'after' },
    );
    if (!project) {
      throw new NotFoundException(INVALID);
    }
    return { project, joined: invitation.role };
  }

  private async findUsable(
    token: string,
    session?: Session,
  ): Promise<InvitationDocument> {
    const invitation = isInvitationToken(token)
      ? await this.invitations
          .findOne({ tokenHash: hashInvitationToken(token), ...this.usable() })
          .session(session ?? null)
      : null;
    if (!invitation) {
      throw new NotFoundException(INVALID);
    }
    return invitation;
  }

  private usable() {
    return {
      expiresAt: { $gt: new Date() },
      $or: [{ maxUses: null }, { $expr: { $lt: ['$uses', '$maxUses'] } }],
    };
  }

  private present(invitation: InvitationDocument) {
    return {
      id: invitation.id as string,
      projectId: invitation.project.toString(),
      role: invitation.role,
      createdBy: {
        userId: invitation.createdBy.user.toString(),
        name: invitation.createdBy.name,
      },
      expiresAt: invitation.expiresAt.toISOString(),
      maxUses: invitation.maxUses,
      uses: invitation.uses,
    };
  }
}
