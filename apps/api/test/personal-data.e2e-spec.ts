// SPDX-License-Identifier: AGPL-3.0-only
import { MailService } from '../src/mail/mail.service.js';
import { auth, useTestApp } from './helpers.js';

const testApp = useTestApp({
  MAIL_TRANSPORT: 'log',
  PUBLIC_URL: 'https://pautado.example',
});
const { api, register } = testApp;

beforeEach(() => {
  vi.spyOn(testApp.get(MailService), 'send').mockResolvedValue();
});

afterEach(() => vi.restoreAllMocks());

describe('exporting personal data', () => {
  it('gives a copy of everything kept about the account, and nothing else', async () => {
    const julia = await register('julia');
    const kevin = await register('kevin');
    const shared = await api()
      .post('/projects')
      .set(auth(kevin))
      .send({ name: 'Kevin’s series' })
      .expect(201);
    await api()
      .post(`/projects/${shared.body.id}/members`)
      .set(auth(kevin))
      .send({ email: 'julia@example.com', role: 'translator' })
      .expect(201);
    const media = await api()
      .post(`/projects/${shared.body.id}/media`)
      .set(auth(kevin))
      .send({ title: 'Pilot' })
      .expect(201);
    const translation = await api()
      .post(`/media/${media.body.id}/translations`)
      .set(auth(kevin))
      .send({ sourceLang: 'en', targetLang: 'es' })
      .expect(201);
    const cues = `/translations/${translation.body.id}/cues`;
    await api()
      .post(cues)
      .set(auth(julia))
      .send({ start: 0, end: 1000, source: 'Hi', text: 'Hola' })
      .expect(201);
    const locked = await api()
      .post(cues)
      .set(auth(kevin))
      .send({ start: 2000, end: 3000, source: 'Bye', text: '' })
      .expect(201);
    await api()
      .post(`/cues/${locked.body.id}/lock`)
      .set(auth(julia))
      .expect(200);
    await api()
      .post(cues)
      .set(auth(kevin))
      .send({ start: 4000, end: 5000, source: 'Secret', text: 'Kevin’s line' })
      .expect(201);
    const own = await api()
      .post('/projects')
      .set(auth(julia))
      .send({ name: 'Julia’s project' })
      .expect(201);
    await api()
      .post(`/projects/${own.body.id}/invitations`)
      .set(auth(julia))
      .send({ role: 'reviewer', maxUses: 3 })
      .expect(201);
    await api()
      .post('/auth/password-reset')
      .send({ email: 'julia@example.com' })
      .expect(202);
    await api()
      .post('/reports')
      .send({
        reason: 'other',
        location: 'https://pautado.example/projects/1',
        details: 'Something to look at, please.',
        reporterName: 'Julia',
        reporterEmail: 'JULIA@example.com',
      })
      .expect(201);

    await api().get('/auth/me/export').expect(401);
    const res = await api()
      .get('/auth/me/export')
      .set(auth(julia))
      .expect(200)
      .expect('Content-Type', /application\/json/)
      .expect(
        'Content-Disposition',
        /^attachment; filename="?pautado-personal-data-\d{4}-\d{2}-\d{2}\.json"?$/,
      )
      .expect('Cache-Control', 'no-store');

    expect(res.body.account).toMatchObject({
      id: julia.id,
      email: 'julia@example.com',
      displayName: 'julia',
      disabledAt: null,
    });
    expect(
      res.body.projects.map((p: { name: string; role: string }) => [
        p.name,
        p.role,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ['Kevin’s series', 'translator'],
        ['Julia’s project', 'owner'],
      ]),
    );
    expect(res.body.subtitles).toEqual([
      expect.objectContaining({
        project: 'Kevin’s series',
        translation: 'Pilot (en → es)',
        source: 'Hi',
        text: 'Hola',
        lastEditedByYou: true,
        lockedByYouUntil: null,
      }),
      expect.objectContaining({
        source: 'Bye',
        lastEditedByYou: false,
        lockedByYouUntil: expect.any(String),
      }),
    ]);
    expect(res.body.invitationsCreated).toEqual([
      expect.objectContaining({
        project: 'Julia’s project',
        role: 'reviewer',
        maxUses: 3,
      }),
    ]);
    expect(res.body.passwordResetRequests).toHaveLength(1);
    expect(res.body.contentReports).toEqual([
      expect.objectContaining({
        reason: 'other',
        details: 'Something to look at, please.',
        reporterEmail: 'julia@example.com',
      }),
    ]);

    const text = JSON.stringify(res.body);
    expect(text).not.toContain('kevin@example.com');
    expect(text).not.toContain('Kevin’s line');
    expect(text).not.toMatch(/passwordHash|tokenHash|\$argon2/);
  });
});
