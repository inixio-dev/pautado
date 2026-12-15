// SPDX-License-Identifier: AGPL-3.0-only
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Error as MongooseError, Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth-user.js';
import { effectiveQcRules, qcOverrides } from '../common/qc-rules.js';
import { withoutUndefined } from '../common/without-undefined.js';
import {
  Cue,
  Invitation,
  Media,
  Project,
  Translation,
  User,
} from '../database/schemas.js';
import type { ProjectDocument } from '../database/schemas.js';
import { AccessEvents } from '../common/access-events.js';
import { claim, Transactions } from '../database/transactions.js';
import type { Session } from '../database/transactions.js';
import type { ProjectRole } from '../common/roles.js';
import { ProjectAccessService } from './project-access.service.js';
import {
  AddMemberDto,
  CreateProjectDto,
  UpdateMemberDto,
  UpdateProjectDto,
} from './projects.dto.js';

const SAVE_ATTEMPTS = 3;

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly accessEvents: AccessEvents,
    @InjectModel(Project.name) private readonly projects: Model<Project>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Media.name) private readonly media: Model<Media>,
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
    @InjectModel(Cue.name) private readonly cues: Model<Cue>,
    @InjectModel(Invitation.name)
    private readonly invitations: Model<Invitation>,
    private readonly access: ProjectAccessService,
    private readonly transactions: Transactions,
  ) {}

  async create(user: AuthUser, dto: CreateProjectDto) {
    const project = await this.projects.create({
      ...withoutUndefined(dto),
      qcRules: qcOverrides(dto.qcRules),
      members: [{ user: new Types.ObjectId(user.id), role: 'owner' }],
    });
    return this.present(project);
  }

  async listMine(user: AuthUser) {
    const projects = await this.projects
      .find({ 'members.user': new Types.ObjectId(user.id) })
      .sort({ updatedAt: -1 });
    return Promise.all(projects.map((p) => this.present(p)));
  }

  async get(user: AuthUser, id: Types.ObjectId) {
    const { project } = await this.access.require(id, user.id);
    return this.present(project);
  }

  async update(user: AuthUser, id: Types.ObjectId, dto: UpdateProjectDto) {
    const { qcRules, ...rest } = withoutUndefined(dto);
    const project = await this.change(user, id, 'owner', (project) => {
      project.set(rest);
      if (qcRules) {
        project.qcRules = qcOverrides(qcRules);
      }
    });
    return this.present(project);
  }

  async remove(user: AuthUser, id: Types.ObjectId) {
    await this.access.require(id, user.id, 'owner');
    const deleted = await this.transactions.run(
      'project.delete',
      async (session) => {
        await claim(this.projects, { _id: id }, session, 'Project not found');
        return this.purgeWithin(session, [id]);
      },
    );
    this.logger.log(
      { projectId: id.toString(), userId: user.id, ...deleted },
      'Project deleted',
    );
  }

  async purgeWithin(session: Session, ids: Types.ObjectId[]) {
    const filter = { project: { $in: ids } };
    const cues = await this.cues.deleteMany(filter, { session });
    const translations = await this.translations.deleteMany(filter, {
      session,
    });
    const media = await this.media.deleteMany(filter, { session });
    await this.invitations.deleteMany(filter, { session });
    await this.projects.deleteMany({ _id: { $in: ids } }, { session });
    return {
      media: media.deletedCount,
      translations: translations.deletedCount,
      cues: cues.deletedCount,
    };
  }

  async addMember(user: AuthUser, id: Types.ObjectId, dto: AddMemberDto) {
    const invited = await this.users.findOne({
      email: dto.email.toLowerCase(),
    });
    if (!invited) {
      throw new NotFoundException('No account uses that email');
    }
    const project = await this.change(user, id, 'owner', (project) => {
      if (project.members.some((m) => m.user.equals(invited._id))) {
        throw new ConflictException('Already a member');
      }
      project.members.push({ user: invited._id, role: dto.role });
    });
    return this.present(project);
  }

  async updateMember(
    user: AuthUser,
    id: Types.ObjectId,
    memberId: Types.ObjectId,
    dto: UpdateMemberDto,
  ) {
    const project = await this.change(user, id, 'owner', (project) => {
      const member = project.members.find((m) => m.user.equals(memberId));
      if (!member) {
        throw new NotFoundException('Not a member');
      }
      member.role = dto.role;
      this.assertHasOwner(project);
    });
    return this.present(project);
  }

  async removeMember(
    user: AuthUser,
    id: Types.ObjectId,
    memberId: Types.ObjectId,
  ) {
    const leaving = memberId.equals(user.id);
    await this.change(user, id, leaving ? 'translator' : 'owner', (project) => {
      const before = project.members.length;
      project.members = project.members.filter((m) => !m.user.equals(memberId));
      if (project.members.length === before) {
        throw new NotFoundException('Not a member');
      }
      this.assertHasOwner(project);
    });
    this.accessEvents.leftProject(memberId.toString(), id.toString());
  }

  private async change(
    user: AuthUser,
    id: Types.ObjectId,
    minimum: ProjectRole,
    apply: (project: ProjectDocument) => void,
  ): Promise<ProjectDocument> {
    for (let attempt = 1; ; attempt++) {
      const { project } = await this.access.require(id, user.id, minimum);
      apply(project);
      try {
        await project.save();
        return project;
      } catch (error) {
        const stale =
          error instanceof MongooseError.VersionError ||
          error instanceof MongooseError.DocumentNotFoundError;
        if (!stale) {
          throw error;
        }
        if (attempt >= SAVE_ATTEMPTS) {
          this.logger.warn(
            { projectId: id.toString(), userId: user.id, attempt },
            'Project kept changing; giving up',
          );
          throw new ConflictException(
            'The project changed meanwhile; reload and try again',
          );
        }
      }
    }
  }

  private assertHasOwner(project: ProjectDocument) {
    if (!project.members.some((m) => m.role === 'owner')) {
      throw new BadRequestException('A project needs at least one owner');
    }
  }

  async present(project: ProjectDocument) {
    const users = await this.users.find({
      _id: { $in: project.members.map((m) => m.user) },
    });
    const byId = new Map(users.map((u) => [u.id as string, u]));
    return {
      id: project.id as string,
      name: project.name,
      description: project.description,
      qcRules: effectiveQcRules(project.qcRules),
      members: project.members.map((m) => ({
        userId: m.user.toString(),
        displayName: byId.get(m.user.toString())?.displayName ?? '',
        email: byId.get(m.user.toString())?.email ?? '',
        role: m.role,
      })),
    };
  }
}
