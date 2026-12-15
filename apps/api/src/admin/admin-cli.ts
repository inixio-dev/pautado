// SPDX-License-Identifier: AGPL-3.0-only
import { HttpException } from '@nestjs/common';
import type { INestApplicationContext } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import { AccountService } from '../auth/account.service.js';
import { migrationStatus } from '../database/migrations.js';
import { MailService } from '../mail/mail.service.js';
import { Project, User } from '../database/schemas.js';
import { Transactions } from '../database/transactions.js';
import { ProjectsService } from '../projects/projects.service.js';
import { ReportsService } from '../reports/reports.service.js';

export type Print = (line: string) => void;

export const ADMIN_USAGE = `Usage: node dist/apps/api/main.js admin <command>

  users list [--disabled]          Every account, or only disabled ones
  users show <email>               One account and its projects
  users disable <email>            Block an account and end its sessions
  users enable <email>             Unblock an account
  users reset-link <email>         Print a one-hour password reset link
  users delete <email>             Delete an account like its owner would
  projects show <id>               A project and its members
  projects delete <id>             Delete a project with everything in it
  reports list [--all]             Open content reports, or all of them
  reports show <id>                One report in full
  reports resolve <id> <note...>   Close a report, saying what was done
  migrations status                Applied and pending database migrations
  mail test <email>                Send a test email with the current settings`;

class UsageError extends Error {}

const date = (value: Date | null | undefined) =>
  value ? value.toISOString().slice(0, 16).replace('T', ' ') : '-';

export async function runAdminCommand(
  app: INestApplicationContext,
  args: string[],
  print: Print,
): Promise<number> {
  try {
    await dispatch(app, args, print);
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      print(error.message ? `${error.message}\n\n${ADMIN_USAGE}` : ADMIN_USAGE);
      return 2;
    }
    if (error instanceof HttpException) {
      const body = error.getResponse() as
        | string
        | { message?: unknown; projects?: { id: string; name: string }[] };
      print(`Error: ${typeof body === 'string' ? body : String(body.message)}`);
      if (typeof body === 'object' && body.projects) {
        body.projects.forEach((p) => print(`  ${p.id}  ${p.name}`));
      }
      return 1;
    }
    throw error;
  }
}

async function dispatch(
  app: INestApplicationContext,
  args: string[],
  print: Print,
) {
  const [area, command, ...rest] = args;
  const users = app.get<Model<User>>(getModelToken(User.name));
  const projects = app.get<Model<Project>>(getModelToken(Project.name));
  const accounts = app.get(AccountService);
  const reports = app.get(ReportsService);

  const userByEmail = async () => {
    const email = rest[0];
    if (!email) throw new UsageError('Give the email address.');
    const user = await users.findOne({ email: email.toLowerCase() });
    if (!user) throw new HttpException('No account uses that email', 404);
    return user;
  };
  const objectId = () => {
    if (!rest[0] || !Types.ObjectId.isValid(rest[0])) {
      throw new UsageError('Give a valid id.');
    }
    return new Types.ObjectId(rest[0]);
  };

  switch (`${area ?? ''} ${command ?? ''}`) {
    case 'users list': {
      const filter = rest.includes('--disabled')
        ? { disabledAt: { $ne: null } }
        : {};
      const list = await users.find(filter).sort({ _id: 1 }).lean();
      list.forEach((u) =>
        print(
          [
            u._id.toString(),
            u.email,
            u.displayName,
            u.disabledAt ? `disabled ${date(u.disabledAt)}` : 'active',
          ].join('  '),
        ),
      );
      print(`${list.length} account(s)`);
      return;
    }
    case 'users show': {
      const user = await userByEmail();
      print(`id:       ${user.id as string}`);
      print(`email:    ${user.email}`);
      print(`name:     ${user.displayName}`);
      print(
        `status:   ${user.disabledAt ? `disabled since ${date(user.disabledAt)}` : 'active'}`,
      );
      const member = await projects
        .find({ 'members.user': user._id })
        .select('name members')
        .lean();
      print(`projects: ${member.length}`);
      member.forEach((p) => {
        const role = p.members.find((m) => m.user.equals(user._id))?.role;
        print(`  ${p._id.toString()}  ${p.name}  (${role})`);
      });
      return;
    }
    case 'users disable':
    case 'users enable': {
      const user = await userByEmail();
      await accounts.setDisabled(user._id, command === 'disable');
      print(
        command === 'disable'
          ? `${user.email} is disabled and signed out everywhere.`
          : `${user.email} can sign in again.`,
      );
      return;
    }
    case 'users reset-link': {
      const user = await userByEmail();
      print(await accounts.createResetLink(user._id));
      print(
        'Send it to the owner of the account only. It works once, for an hour.',
      );
      return;
    }
    case 'users delete': {
      const user = await userByEmail();
      const result = await accounts.deleteAccount(user._id);
      print(
        `${user.email} deleted. Projects deleted: ${result.deletedProjects}; projects left: ${result.leftProjects}.`,
      );
      return;
    }
    case 'projects show': {
      const project = await projects.findById(objectId()).lean();
      if (!project) throw new HttpException('Project not found', 404);
      print(`name:    ${project.name}`);
      const members = await users
        .find({ _id: { $in: project.members.map((m) => m.user) } })
        .lean();
      const byId = new Map(members.map((u) => [u._id.toString(), u]));
      print(`members: ${project.members.length}`);
      project.members.forEach((m) => {
        const u = byId.get(m.user.toString());
        print(
          `  ${m.role.padEnd(10)} ${u?.email ?? '?'}  ${u?.displayName ?? ''}`,
        );
      });
      return;
    }
    case 'projects delete': {
      const id = objectId();
      const transactions = app.get(Transactions);
      const service = app.get(ProjectsService);
      const result = await transactions.run(
        'admin.project.delete',
        async (session) => {
          const found = await projects.exists({ _id: id }).session(session);
          if (!found) throw new HttpException('Project not found', 404);
          return service.purgeWithin(session, [id]);
        },
      );
      print(
        `Project deleted with ${result.media} media, ${result.translations} translations and ${result.cues} cues.`,
      );
      return;
    }
    case 'reports list': {
      const list = await reports.list(rest.includes('--all'));
      list.forEach((r) =>
        print(
          [
            r._id.toString(),
            date((r as { createdAt?: Date }).createdAt),
            r.reason,
            r.resolvedAt ? 'resolved' : 'open',
            r.location.slice(0, 80),
          ].join('  '),
        ),
      );
      print(`${list.length} report(s)`);
      return;
    }
    case 'reports show': {
      if (!rest[0]) throw new UsageError('Give the report id.');
      const r = await reports.find(rest[0]);
      print(`reason:   ${r.reason}`);
      print(`content:  ${r.location}`);
      print(`from:     ${r.reporterName} <${r.reporterEmail}>`);
      print(`received: ${date((r as { createdAt?: Date }).createdAt)}`);
      print(
        `status:   ${r.resolvedAt ? `resolved ${date(r.resolvedAt)}: ${r.resolution}` : 'open'}`,
      );
      print('');
      print(r.details);
      return;
    }
    case 'reports resolve': {
      const [id, ...note] = rest;
      if (!id || note.length === 0) {
        throw new UsageError('Give the report id and what was done.');
      }
      await reports.resolve(id, note.join(' '));
      print('Report resolved.');
      return;
    }
    case 'migrations status': {
      const connection = app.get<Connection>(getConnectionToken());
      const status = await migrationStatus(connection);
      status.applied.forEach((m) =>
        print(`applied  ${m._id}  ${date(m.appliedAt)}`),
      );
      status.pending.forEach((m) =>
        print(`pending  ${m.id}  ${m.description}`),
      );
      status.unknown.forEach((id) =>
        print(`unknown  ${id}  (from a newer version)`),
      );
      return;
    }
    case 'mail test': {
      const to = rest[0];
      if (!to?.includes('@')) throw new UsageError('Give the email address.');
      const mail = app.get(MailService);
      if (!mail.enabled) {
        throw new HttpException(
          'Email is off (MAIL_TRANSPORT=none). Set MAIL_TRANSPORT=smtp, SMTP_URL and MAIL_FROM.',
          503,
        );
      }
      try {
        await mail.verify();
        await mail.send({
          to,
          subject: 'Pautado test email',
          text: `This test email comes from the Pautado server at ${mail.publicUrl}.\n\nIf you got it, password recovery and content reports can send email.\n`,
        });
      } catch (error) {
        throw new HttpException(
          `The email could not be sent: ${error instanceof Error ? error.message : String(error)}`,
          502,
        );
      }
      print(
        mail.transport === 'smtp'
          ? `Sent a test email to ${to}. Check that it arrived, and not in spam.`
          : `MAIL_TRANSPORT=log: the email was written to the log, not sent.`,
      );
      return;
    }
    default:
      throw new UsageError(area ? `Unknown command: ${args.join(' ')}` : '');
  }
}
