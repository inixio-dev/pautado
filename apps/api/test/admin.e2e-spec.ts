// SPDX-License-Identifier: AGPL-3.0-only
import { runAdminCommand } from '../src/admin/admin-cli.js';
import { MailService } from '../src/mail/mail.service.js';
import type { Mail } from '../src/mail/mail.service.js';
import { auth, PASSWORD, useTestApp } from './helpers.js';
import type { Account } from './helpers.js';

const testApp = useTestApp({
  MAIL_TRANSPORT: 'log',
  PUBLIC_URL: 'https://pautado.example',
  INSTANCE_CONTACT_EMAIL: 'operator@example.com',
});
const { api, register } = testApp;

async function admin(...args: string[]) {
  const lines: string[] = [];
  const code = await runAdminCommand(testApp.app(), args, (line) =>
    lines.push(line),
  );
  return { code, output: lines.join('\n') };
}

let owner: Account;
let projectId: string;

beforeAll(async () => {
  owner = await register('owner');
  const project = await api()
    .post('/projects')
    .set(auth(owner))
    .send({ name: 'Reported series' })
    .expect(201);
  projectId = project.body.id;
});

describe('admin users', () => {
  it('lists and shows accounts', async () => {
    const list = await admin('users', 'list');
    expect(list.code).toBe(0);
    expect(list.output).toContain('owner@example.com');
    const shown = await admin('users', 'show', 'OWNER@example.com');
    expect(shown.output).toContain(`${projectId}  Reported series  (owner)`);
    expect((await admin('users', 'show', 'ghost@example.com')).code).toBe(1);
  });

  it('disables an account at once and enables it again', async () => {
    const troll = await register('troll');
    const disabled = await admin('users', 'disable', 'troll@example.com');
    expect(disabled.output).toContain('disabled and signed out everywhere');
    await api().get('/auth/me').set(auth(troll)).expect(401);
    await api()
      .post('/auth/login')
      .send({ email: 'troll@example.com', password: PASSWORD })
      .expect(401);
    expect((await admin('users', 'list', '--disabled')).output).toContain(
      'troll@example.com',
    );
    await admin('users', 'enable', 'troll@example.com');
    await api()
      .post('/auth/login')
      .send({ email: 'troll@example.com', password: PASSWORD })
      .expect(200);
  });

  it('prints a reset link that works', async () => {
    await register('forgetful');
    const { output } = await admin(
      'users',
      'reset-link',
      'forgetful@example.com',
    );
    const token = /token=([A-Za-z0-9_-]{32})/.exec(output)![1];
    await api()
      .post('/auth/password-reset/confirm')
      .send({ token, password: 'remembered-at-last' })
      .expect(200);
  });

  it('deletes an account, or says which projects stop it', async () => {
    await register('leaver');
    const left = await admin('users', 'delete', 'leaver@example.com');
    expect(left.code).toBe(0);
    expect(left.output).toContain('leaver@example.com deleted');

    const boss = await register('boss');
    await register('helper');
    const project = await api()
      .post('/projects')
      .set(auth(boss))
      .send({ name: 'Boss project' })
      .expect(201);
    await api()
      .post(`/projects/${project.body.id}/members`)
      .set(auth(boss))
      .send({ email: 'helper@example.com', role: 'translator' })
      .expect(201);
    const blocked = await admin('users', 'delete', 'boss@example.com');
    expect(blocked.code).toBe(1);
    expect(blocked.output).toContain('Make someone else an owner');
    expect(blocked.output).toContain(`${project.body.id}  Boss project`);
  });

  it('explains how to use it', async () => {
    const result = await admin('users', 'frobnicate');
    expect(result.code).toBe(2);
    expect(result.output).toContain('Unknown command: users frobnicate');
    expect(result.output).toContain('users disable <email>');
  });
});

describe('content reports', () => {
  it('stores a report, tells the operator and lets the admin resolve it', async () => {
    const sent: Mail[] = [];
    vi.spyOn(testApp.get(MailService), 'send').mockImplementation((mail) => {
      sent.push(mail);
      return Promise.resolve();
    });
    await api()
      .post('/reports')
      .send({
        reason: 'copyright',
        location: 'x',
        details: 'short',
        reporterName: 'R',
        reporterEmail: 'r@example.com',
      })
      .expect(400);
    const { body } = await api()
      .post('/reports')
      .send({
        reason: 'copyright',
        location: `https://pautado.example/projects/${projectId}`,
        details: 'These subtitles copy our official translation word for word.',
        reporterName: 'Rights Holder',
        reporterEmail: 'legal@studio.example',
      })
      .expect(201);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: 'operator@example.com',
      replyTo: 'legal@studio.example',
    });
    expect(sent[0].subject).toContain(body.id);
    vi.restoreAllMocks();

    expect((await admin('reports', 'list')).output).toContain(body.id);
    expect((await admin('reports', 'show', body.id)).output).toContain(
      'copy our official translation',
    );
    expect((await admin('projects', 'show', projectId)).output).toContain(
      'owner@example.com',
    );
    const deleted = await admin('projects', 'delete', projectId);
    expect(deleted.output).toContain('Project deleted');
    await api().get(`/projects/${projectId}`).set(auth(owner)).expect(404);
    await admin('reports', 'resolve', body.id, 'Project', 'removed');
    expect((await admin('reports', 'list')).output).not.toContain(body.id);
    expect((await admin('reports', 'list', '--all')).output).toContain(body.id);
  });
});

describe('migrations', () => {
  it('has applied every migration on start', async () => {
    const { output } = await admin('migrations', 'status');
    expect(output).toMatch(/^applied {2}0001-account-security/m);
    expect(output).not.toContain('pending');
  });
});

describe('admin mail test', () => {
  it('sends a test email with the current settings', async () => {
    const mail = testApp.get(MailService);
    const send = vi.spyOn(mail, 'send');
    const { code, output } = await admin('mail', 'test', 'me@example.com');
    expect(code).toBe(0);
    expect(output).toContain('MAIL_TRANSPORT=log');
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'me@example.com',
        subject: 'Pautado test email',
        text: expect.stringContaining('https://pautado.example'),
      }),
    );
    send.mockRestore();
  });

  it('explains why the email could not be sent', async () => {
    const mail = testApp.get(MailService);
    const verify = vi
      .spyOn(mail, 'verify')
      .mockRejectedValue(new Error('Invalid login: 535 Authentication failed'));
    const { code, output } = await admin('mail', 'test', 'me@example.com');
    expect(code).toBe(1);
    expect(output).toBe(
      'Error: The email could not be sent: Invalid login: 535 Authentication failed',
    );
    verify.mockRestore();
  });

  it('needs an address', async () => {
    expect((await admin('mail', 'test')).code).toBe(2);
  });
});
