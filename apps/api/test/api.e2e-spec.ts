// SPDX-License-Identifier: AGPL-3.0-only
import { io, type Socket } from 'socket.io-client';
import { auth, useTestApp } from './helpers.js';
import type { Account } from './helpers.js';

const SRT_WINDOWS_1252 = Buffer.from(
  '1\r\n00:00:01,000 --> 00:00:03,000\r\nWhere are we?\r\n\r\n' +
    '2\r\n00:00:04,000 --> 00:00:06,000\r\nNo idea.\r\nRun!\r\n\r\n' +
    '3\r\n00:00:06,010 --> 00:00:06,500\r\nCafé\r\n',
  'latin1',
);

const testApp = useTestApp();
const { api, register } = testApp;

describe('authentication', () => {
  it('lets the health check through and nothing else', async () => {
    await api().get('/health').expect(200);
    await api().get('/projects').expect(401);
  });

  it('refuses forged and unsigned tokens', async () => {
    const forged = (alg: string, signature: string) =>
      [
        Buffer.from(JSON.stringify({ alg, typ: 'JWT' })).toString('base64url'),
        Buffer.from(
          JSON.stringify({ sub: '0'.repeat(24), name: 'Mallory' }),
        ).toString('base64url'),
        signature,
      ].join('.');
    await api()
      .get('/auth/me')
      .set('Authorization', `Bearer ${forged('none', '')}`)
      .expect(401);
    await api()
      .get('/auth/me')
      .set('Authorization', `Bearer ${forged('HS256', 'abc')}`)
      .expect(401);
  });

  it('logs in with the right password only, with the same error for unknown emails', async () => {
    await register('login-test');
    const ok = await api()
      .post('/auth/login')
      .send({
        email: 'LOGIN-TEST@example.com',
        password: 'correct horse battery',
      })
      .expect(200);
    await api()
      .get('/auth/me')
      .set('Authorization', `Bearer ${ok.body.accessToken}`)
      .expect(200);

    const wrong = await api()
      .post('/auth/login')
      .send({ email: 'login-test@example.com', password: 'wrong password' })
      .expect(401);
    const unknown = await api()
      .post('/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrong password' })
      .expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });

  it('never returns password hashes', async () => {
    const account = await register('hash-test');
    const me = await api().get('/auth/me').set(auth(account)).expect(200);
    expect(JSON.stringify(me.body)).not.toMatch(/scrypt|passwordHash/);
  });
});

describe('translating an episode as a team', () => {
  let owner: Account;
  let translator: Account;
  let reviewer: Account;
  let outsider: Account;
  let projectId: string;
  let translationId: string;
  let cues: Array<{ id: string; version: number; source: string }>;

  beforeAll(async () => {
    [owner, translator, reviewer, outsider] = await Promise.all(
      ['owner', 'translator', 'reviewer', 'outsider'].map(register),
    );
  });

  it('sets up a project with members, an episode and a translation', async () => {
    const project = await api()
      .post('/projects')
      .set(auth(owner))
      .send({ name: 'Series', qcRules: { maxCps: 15 } })
      .expect(201);
    projectId = project.body.id;
    expect(project.body.qcRules).toMatchObject({ maxCps: 15, maxCpl: 42 });

    for (const role of ['translator', 'reviewer']) {
      await api()
        .post(`/projects/${projectId}/members`)
        .set(auth(owner))
        .send({ email: `${role}@example.com`, role })
        .expect(201);
    }

    const media = await api()
      .post(`/projects/${projectId}/media`)
      .set(auth(owner))
      .send({ title: '../../etc/passwd "Pilot"', group: 'Season 1', order: 1 })
      .expect(201);

    await api()
      .post(`/media/${media.body.id}/translations`)
      .set(auth(translator))
      .send({ sourceLang: 'en', targetLang: 'es' })
      .expect(403);
    const translation = await api()
      .post(`/media/${media.body.id}/translations`)
      .set(auth(reviewer))
      .send({ sourceLang: 'en', targetLang: 'es' })
      .expect(201);
    translationId = translation.body.id;
  });

  it('hides projects and translations from non-members', async () => {
    await api().get(`/projects/${projectId}`).set(auth(outsider)).expect(404);
    await api()
      .get(`/translations/${translationId}`)
      .set(auth(outsider))
      .expect(404);
    await api()
      .get(`/translations/${translationId}/cues`)
      .set(auth(outsider))
      .expect(404);
    const mine = await api().get('/projects').set(auth(outsider)).expect(200);
    expect(mine.body).toEqual([]);
  });

  it('only lets reviewers and owners import, and never anonymously', async () => {
    await api()
      .post(`/translations/${translationId}/import`)
      .attach('file', SRT_WINDOWS_1252, 'pilot.srt')
      .expect(401);
    await api()
      .post(`/translations/${translationId}/import`)
      .set(auth(translator))
      .attach('file', SRT_WINDOWS_1252, 'pilot.srt')
      .expect(403);
  });

  it('imports a Windows-1252 SRT with multi-line cues', async () => {
    const res = await api()
      .post(`/translations/${translationId}/import`)
      .set(auth(reviewer))
      .attach('file', SRT_WINDOWS_1252, 'pilot.srt')
      .expect(200);
    expect(res.body).toMatchObject({
      imported: 3,
      format: 'srt',
      encoding: 'windows-1252',
      warnings: [],
    });

    const list = await api()
      .get(`/translations/${translationId}/cues`)
      .set(auth(translator))
      .expect(200);
    cues = list.body;
    expect(cues.map((c) => c.source)).toEqual([
      'Where are we?',
      'No idea.\nRun!',
      'Café',
    ]);

    const translation = await api()
      .get(`/translations/${translationId}`)
      .set(auth(translator));
    expect(translation.body.progress).toEqual({ total: 3, translated: 0 });
  });

  it('rejects files that are not subtitles', async () => {
    await api()
      .post(`/translations/${translationId}/import`)
      .set(auth(reviewer))
      .attach('file', Buffer.from('hello'), 'notes.txt')
      .expect(400);
    const list = await api()
      .get(`/translations/${translationId}/cues`)
      .set(auth(translator));
    expect(list.body).toHaveLength(3);
  });

  it('rejects files with a subtitle longer than an editor may write', async () => {
    const long = `1\n00:00:01,000 --> 00:00:02,000\n${'<'.repeat(1001)}\n`;
    const res = await api()
      .post(`/translations/${translationId}/import`)
      .set(auth(reviewer))
      .attach('file', Buffer.from(long), 'long.srt')
      .expect(400);
    expect(res.body.message).toBe('Subtitle 1 is longer than 1000 characters');
    const list = await api()
      .get(`/translations/${translationId}/cues`)
      .set(auth(translator));
    expect(list.body).toHaveLength(3);
  });

  it('makes people take turns on a cue, and refuses stale saves', async () => {
    const [first] = cues;
    const locked = await api()
      .post(`/cues/${first.id}/lock`)
      .set(auth(translator))
      .expect(200);
    expect(locked.body.lock).toMatchObject({ name: 'translator' });

    const blocked = await api()
      .post(`/cues/${first.id}/lock`)
      .set(auth(owner))
      .expect(409);
    expect(blocked.body.message).toMatch(/translator is editing/);

    await api()
      .patch(`/cues/${first.id}`)
      .set(auth(owner))
      .send({ version: first.version, text: 'Hijacked' })
      .expect(409);

    const saved = await api()
      .patch(`/cues/${first.id}`)
      .set(auth(translator))
      .send({ version: first.version, text: '¿Dónde estamos?' })
      .expect(200);
    expect(saved.body).toMatchObject({
      version: 2,
      text: '¿Dónde estamos?',
      lastEditedBy: { name: 'translator' },
    });

    const stale = await api()
      .patch(`/cues/${first.id}`)
      .set(auth(translator))
      .send({ version: first.version, text: 'Older edit' })
      .expect(409);
    expect(stale.body.cue.text).toBe('¿Dónde estamos?');

    await api()
      .patch(`/cues/${first.id}`)
      .set(auth(translator))
      .send({ version: 2, end: 500 })
      .expect(400);

    await api()
      .patch(`/cues/${first.id}`)
      .set(auth(translator))
      .send({ version: 2, source: 'Changed original' })
      .expect(403);

    const released = await api()
      .patch(`/cues/${first.id}`)
      .set(auth(translator))
      .send({ version: 2, text: '¿Dónde estamos?', release: true })
      .expect(200);
    expect(released.body.lock).toBeNull();
  });

  it('refuses unknown fields instead of saving them', async () => {
    const [, second] = cues;
    await api()
      .post(`/cues/${second.id}/lock`)
      .set(auth(translator))
      .expect(200);
    await api()
      .patch(`/cues/${second.id}`)
      .set(auth(translator))
      .send({
        version: 1,
        text: 'No ni idea.\n¡Corre!',
        translation: translationId,
        project: projectId,
      })
      .expect(400);
    await api()
      .patch(`/cues/${second.id}`)
      .set(auth(translator))
      .send({ version: 1, text: 'Ni idea.\n¡Corre!', release: true })
      .expect(200);
  });

  it('pushes changes to subscribed members only', async () => {
    const connect = (token?: string) =>
      io(testApp.baseUrl, {
        auth: token ? { token } : {},
        transports: ['websocket'],
        forceNew: true,
      });

    const anonymous = connect();
    const anonymousResult = await new Promise<string>((resolve) => {
      anonymous.on('unauthorized', () => resolve('unauthorized'));
      anonymous.on('disconnect', () => resolve('disconnected'));
    });
    expect(['unauthorized', 'disconnected']).toContain(anonymousResult);
    anonymous.close();

    const intruder = connect(outsider.token);
    const intruderAck = await intruder.emitWithAck('subscribe', {
      translationId,
    });
    expect(intruderAck).toEqual({ ok: false, error: 'Translation not found' });
    intruder.close();

    const watcher: Socket = connect(reviewer.token);
    expect(await watcher.emitWithAck('subscribe', { translationId })).toEqual({
      ok: true,
    });
    const event = new Promise<{ text: string }>((resolve) =>
      watcher.once('cue.updated', resolve),
    );

    const third = cues[2];
    await api()
      .post(`/cues/${third.id}/lock`)
      .set(auth(translator))
      .expect(200);
    await api()
      .patch(`/cues/${third.id}`)
      .set(auth(translator))
      .send({ version: 1, text: 'Café', release: true })
      .expect(200);
    expect((await event).text).toBe('Café');
    watcher.close();
  });

  it('checks the subtitles against the project rules', async () => {
    const qc = await api()
      .get(`/translations/${translationId}/qc`)
      .set(auth(translator))
      .expect(200);
    expect(qc.body.rules.maxCps).toBe(15);
    const codes = qc.body.issues.map((i: { cueId: string; code: string }) => [
      i.cueId,
      i.code,
    ]);
    expect(codes).toContainEqual([cues[2].id, 'min-duration']);
    expect(codes).toContainEqual([cues[2].id, 'min-gap']);
  });

  it('exports an SRT with a safe file name', async () => {
    const res = await api()
      .get(`/translations/${translationId}/export?format=srt`)
      .set(auth(translator))
      .expect(200);
    expect(res.text).toBe(
      '1\n00:00:01,000 --> 00:00:03,000\n¿Dónde estamos?\n\n' +
        '2\n00:00:04,000 --> 00:00:06,000\nNi idea.\n¡Corre!\n\n' +
        '3\n00:00:06,010 --> 00:00:06,500\nCafé\n',
    );
    const disposition = res.headers['content-disposition'] as string;
    expect(disposition).toMatch(/^attachment;/);
    expect(disposition).not.toMatch(/\.\.\/|\//);
  });

  it('follows the review workflow and freezes approved work', async () => {
    const status = (account: Account, value: string) =>
      api()
        .post(`/translations/${translationId}/status`)
        .set(auth(account))
        .send({ status: value });

    await status(translator, 'approved').expect(400);
    await status(translator, 'in_review').expect(200);

    await api()
      .post(`/cues/${cues[0].id}/lock`)
      .set(auth(translator))
      .expect(403);
    await api()
      .post(`/cues/${cues[0].id}/lock`)
      .set(auth(reviewer))
      .expect(200);
    await api()
      .delete(`/cues/${cues[0].id}/lock`)
      .set(auth(reviewer))
      .expect(200);

    await status(translator, 'approved').expect(403);
    await status(reviewer, 'approved').expect(200);
    await api().post(`/cues/${cues[0].id}/lock`).set(auth(owner)).expect(403);
    await status(reviewer, 'in_review').expect(403);
    await status(owner, 'in_review').expect(200);
  });

  it('deletes a project with everything in it', async () => {
    await api()
      .delete(`/projects/${projectId}`)
      .set(auth(reviewer))
      .expect(403);
    await api().delete(`/projects/${projectId}`).set(auth(owner)).expect(204);
    await api()
      .get(`/translations/${translationId}`)
      .set(auth(owner))
      .expect(404);
    await api().post(`/cues/${cues[0].id}/lock`).set(auth(owner)).expect(404);
  });
});
