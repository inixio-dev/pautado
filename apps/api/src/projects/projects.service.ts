// SPDX-License-Identifier: AGPL-3.0-only
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth-user.js';
import { effectiveQcRules, qcOverrides } from '../common/qc-rules.js';
import { withoutUndefined } from '../common/without-undefined.js';
import { Cue, Media, Project, Translation, User } from '../database/schemas.js';
import type { ProjectDocument } from '../database/schemas.js';
import { ProjectAccessService } from './project-access.service.js';
import {
  AddMemberDto,
  CreateProjectDto,
  UpdateMemberDto,
  UpdateProjectDto,
} from './projects.dto.js';

@Injectable()
export class ProjectsService {
  constructor(
    @InjectModel(Project.name) private readonly projects: Model<Project>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Media.name) private readonly media: Model<Media>,
    @InjectModel(Translation.name)
    private readonly translations: Model<Translation>,
    @InjectModel(Cue.name) private readonly cues: Model<Cue>,
    private readonly access: ProjectAccessService,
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
    const { project } = await this.access.require(id, user.id, 'owner');
    const { qcRules, ...rest } = withoutUndefined(dto);
    project.set(rest);
    if (qcRules) {
      project.qcRules = qcOverrides(qcRules);
    }
    await project.save();
    return this.present(project);
  }

  async remove(user: AuthUser, id: Types.ObjectId) {
    await this.access.require(id, user.id, 'owner');
    await this.cues.deleteMany({ project: id });
    await this.translations.deleteMany({ project: id });
    await this.media.deleteMany({ project: id });
    await this.projects.deleteOne({ _id: id });
  }

  async addMember(user: AuthUser, id: Types.ObjectId, dto: AddMemberDto) {
    const { project } = await this.access.require(id, user.id, 'owner');
    const invited = await this.users.findOne({
      email: dto.email.toLowerCase(),
    });
    if (!invited) {
      throw new NotFoundException('No account uses that email');
    }
    if (project.members.some((m) => m.user.equals(invited._id))) {
      throw new ConflictException('Already a member');
    }
    project.members.push({ user: invited._id, role: dto.role });
    await project.save();
    return this.present(project);
  }

  async updateMember(
    user: AuthUser,
    id: Types.ObjectId,
    memberId: Types.ObjectId,
    dto: UpdateMemberDto,
  ) {
    const { project } = await this.access.require(id, user.id, 'owner');
    const member = project.members.find((m) => m.user.equals(memberId));
    if (!member) {
      throw new NotFoundException('Not a member');
    }
    member.role = dto.role;
    this.assertHasOwner(project);
    await project.save();
    return this.present(project);
  }

  async removeMember(
    user: AuthUser,
    id: Types.ObjectId,
    memberId: Types.ObjectId,
  ) {
    const leaving = memberId.equals(user.id);
    const { project } = await this.access.require(
      id,
      user.id,
      leaving ? 'translator' : 'owner',
    );
    const before = project.members.length;
    project.members = project.members.filter((m) => !m.user.equals(memberId));
    if (project.members.length === before) {
      throw new NotFoundException('Not a member');
    }
    this.assertHasOwner(project);
    await project.save();
  }

  private assertHasOwner(project: ProjectDocument) {
    if (!project.members.some((m) => m.role === 'owner')) {
      throw new BadRequestException('A project needs at least one owner');
    }
  }

  private async present(project: ProjectDocument) {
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
