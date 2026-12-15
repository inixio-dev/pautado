// SPDX-License-Identifier: AGPL-3.0-only
import type { MockInstance } from 'vitest';
import { Types } from 'mongoose';
import type { Mail } from '../src/mail/mail.service.js';
import { MailService } from '../src/mail/mail.service.js';
import { auth, PASSWORD, useTestApp } from './helpers.js';
import type { Account } from './helpers.js';

const testApp = useTestApp({
  MAIL_TRANSPORT: 'log',
  TRUST_PROXY: '1',
  PUBLIC_URL: 'https://pautado.example',
});
const { api, raw, db, register } = testApp;

const NEW_PASSWORD = 'a-brand-new-password';
let sent: Mail[];
let send: MockInstance<MailService['send']>;

beforeEach(() => {
  sent = [];
  send = vi
    .spyOn(testApp.get(MailService), 'send')
    .mockImplementation((mail) => {
      sent.push(mail);
      return Promise.resolve();
    });
});

afterEach(() => vi.restoreAllMocks());

const login = (email: string, password = PASSWORD) =>
  api().post('/auth/login').send({ email, password });

let address = 0;
const requestReset = (email: string, language?: string) =>
  api()
    .post('/auth/password-reset')
    .set('X-Forwarded-For', `198.51.100.${++address}`)
    .send(language ? { email, language } : { email });

const linkToken = (mail: Mail) =>
  /\/reset-password\?token=([A-Za-z0-9_-]{32})/.exec(mail.text)![1];

describe('profile and password', () => {
  let ana: Account;

  beforeAll(async () => {
    ana = await register('ana');
  });

  it('changes the display name everywhere at once', async () => {
    const { body } = await api()
      .patch('/auth/me')
      .set(auth(ana))
      .send({ displayName: 'Ana García' })
      .expect(200);
    expect(body.displayName).toBe('Ana García');
    const project = await api()
      .post('/projects')
      .set(auth(ana))
      .send({ name: 'Named' })
      .expect(201);
    expect(project.body.members[0].displayName).toBe('Ana García');
  });

  it('changes the password and signs out every other session', async () => {
    const other = (await login('ana@example.com').expect(200)).body
      .accessToken as string;
    await api()
      .post('/auth/password')
      .set(auth(ana))
      .send({ currentPassword: 'wrong-password', newPassword: NEW_PASSWORD })
      .expect(403);
    const changed = await api()
      .post('/auth/password')
      .set(auth(ana))
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
      .expect(200);
    await api().get('/auth/me').set(auth(ana)).expect(401);
    await api()
      .get('/auth/me')
      .set(auth({ token: other, id: '' }))
      .expect(401);
    await api()
      .get('/auth/me')
      .set(auth({ token: changed.body.accessToken, id: '' }))
      .expect(200);
    await login('ana@example.com').expect(401);
    await login('ana@example.com', NEW_PASSWORD).expect(200);
  });

  it('signs out everywhere', async () => {
    const bea = await register('bea');
    const second = (await login('bea@example.com').expect(200)).body
      .accessToken as string;
    await api().post('/auth/sessions/revoke').set(auth(bea)).expect(204);
    await api().get('/auth/me').set(auth(bea)).expect(401);
    await api()
      .get('/auth/me')
      .set(auth({ token: second, id: '' }))
      .expect(401);
    await login('bea@example.com').expect(200);
  });
});

describe('password recovery', () => {
  beforeAll(async () => {
    await register('carla');
  });

  it('sends a link that sets a new password once', async () => {
    await requestReset('CARLA@example.com', 'es').expect(202);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('carla@example.com');
    expect(sent[0].subject).toBe('Restablece tu contraseña de Pautado');
    expect(sent[0].text).toContain(
      'https://pautado.example/reset-password?token=',
    );
    const token = linkToken(sent[0]);

    const old = (await login('carla@example.com').expect(200)).body
      .accessToken as string;
    const reset = await raw()
      .post('/auth/password-reset/confirm')
      .set('x-csrf-protection', '1')
      .send({ token, password: NEW_PASSWORD })
      .expect(200);
    expect(reset.headers['set-cookie']?.[0]).toMatch(/^pautado_session=/);
    await api()
      .get('/auth/me')
      .set(auth({ token: old, id: '' }))
      .expect(401);
    await login('carla@example.com', NEW_PASSWORD).expect(200);
    await api()
      .post('/auth/password-reset/confirm')
      .send({ token, password: 'yet-another-password' })
      .expect(404);
    expect(await db().collection('passwordresets').countDocuments()).toBe(0);
  });

  it('does not reveal whether an email has an account', async () => {
    await requestReset('nobody@example.com').expect(202);
    expect(sent).toHaveLength(0);
  });

  it('sends one email a minute at most', async () => {
    await register('dora');
    await requestReset('dora@example.com').expect(202);
    await requestReset('dora@example.com').expect(202);
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('Reset your Pautado password');
  });

  it('limits how often one address can ask', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await api()
        .post('/auth/password-reset')
        .set('X-Forwarded-For', '203.0.113.50')
        .send({ email: `nobody${i}@example.com` });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it('rejects expired and made-up links', async () => {
    await api()
      .post('/auth/password-reset/confirm')
      .send({ token: 'x'.repeat(32), password: NEW_PASSWORD })
      .expect(404);
    await api()
      .post('/auth/password-reset/confirm')
      .send({ token: '../../etc', password: NEW_PASSWORD })
      .expect(404);
    await register('eva');
    await requestReset('eva@example.com').expect(202);
    await db()
      .collection('passwordresets')
      .updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await api()
      .post('/auth/password-reset/confirm')
      .send({ token: linkToken(sent[0]), password: NEW_PASSWORD })
      .expect(404);
  });

  it('gives a clear error when the email cannot be sent', async () => {
    const fran = await register('fran');
    send.mockRejectedValueOnce(new Error('SMTP down'));
    await requestReset('fran@example.com').expect(503);
    expect(
      await db()
        .collection('passwordresets')
        .countDocuments({ user: new Types.ObjectId(fran.id) }),
    ).toBe(0);
  });
});

describe('deleting an account', () => {
  it('asks for the password, removes the account and anonymises its edits', async () => {
    const gina = await register('gina');
    const hugo = await register('hugo');
    const shared = await api()
      .post('/projects')
      .set(auth(hugo))
      .send({ name: 'Shared' })
      .expect(201);
    await api()
      .post(`/projects/${shared.body.id}/members`)
      .set(auth(hugo))
      .send({ email: 'gina@example.com', role: 'translator' })
      .expect(201);
    const media = await api()
      .post(`/projects/${shared.body.id}/media`)
      .set(auth(hugo))
      .send({ title: 'Pilot' })
      .expect(201);
    const translation = await api()
      .post(`/media/${media.body.id}/translations`)
      .set(auth(hugo))
      .send({ sourceLang: 'en', targetLang: 'es' })
      .expect(201);
    const cue = await api()
      .post(`/translations/${translation.body.id}/cues`)
      .set(auth(gina))
      .send({ start: 0, end: 1000, source: 'Hi', text: 'Hola' })
      .expect(201);
    const own = await api()
      .post('/projects')
      .set(auth(gina))
      .send({ name: 'Only mine' })
      .expect(201);

    await api()
      .delete('/auth/me')
      .set(auth(gina))
      .send({ password: 'wrong-password' })
      .expect(403);
    const res = await api()
      .delete('/auth/me')
      .set(auth(gina))
      .send({ password: PASSWORD })
      .expect(200);
    expect(res.body).toEqual({ deletedProjects: 1, leftProjects: 1 });

    await api().get('/auth/me').set(auth(gina)).expect(401);
    await login('gina@example.com').expect(401);
    await api().get(`/projects/${own.body.id}`).set(auth(hugo)).expect(404);
    expect(
      await db().collection('projects').countDocuments({ name: 'Only mine' }),
    ).toBe(0);
    const after = await api()
      .get(`/projects/${shared.body.id}`)
      .set(auth(hugo))
      .expect(200);
    expect(after.body.members).toHaveLength(1);
    const cues = await api()
      .get(`/translations/${translation.body.id}/cues`)
      .set(auth(hugo))
      .expect(200);
    expect(
      cues.body.find((c: { id: string }) => c.id === cue.body.id),
    ).toMatchObject({
      text: 'Hola',
      lastEditedBy: { name: 'Deleted account' },
    });
    expect(
      await db()
        .collection('users')
        .countDocuments({ email: 'gina@example.com' }),
    ).toBe(0);
  });

  it('refuses while the account is the only owner of a shared project', async () => {
    const ivan = await register('ivan');
    await register('julia');
    const project = await api()
      .post('/projects')
      .set(auth(ivan))
      .send({ name: 'Needs an owner' })
      .expect(201);
    await api()
      .post(`/projects/${project.body.id}/members`)
      .set(auth(ivan))
      .send({ email: 'julia@example.com', role: 'reviewer' })
      .expect(201);
    const res = await api()
      .delete('/auth/me')
      .set(auth(ivan))
      .send({ password: PASSWORD })
      .expect(409);
    expect(res.body.projects).toEqual([
      { id: project.body.id, name: 'Needs an owner' },
    ]);
    await api().get('/auth/me').set(auth(ivan)).expect(200);
  });
});
