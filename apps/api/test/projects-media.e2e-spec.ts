// SPDX-License-Identifier: AGPL-3.0-only
import { auth, PASSWORD, useTestApp } from './helpers.js';
import type { Account } from './helpers.js';

const { api, register } = useTestApp();

let owner: Account;
let translator: Account;
let outsider: Account;
let projectId: string;

beforeAll(async () => {
  [owner, translator, outsider] = await Promise.all(
    ['owner', 'translator', 'outsider'].map(register),
  );
  const project = await api()
    .post('/projects')
    .set(auth(owner))
    .send({ name: 'Films' })
    .expect(201);
  projectId = project.body.id;
  await api()
    .post(`/projects/${projectId}/members`)
    .set(auth(owner))
    .send({ email: 'translator@example.com', role: 'translator' })
    .expect(201);
});

describe('accounts', () => {
  it('refuses a second account with the same email, whatever the case', async () => {
    await api()
      .post('/auth/register')
      .send({
        email: 'OWNER@example.com',
        displayName: 'Copy',
        password: PASSWORD,
      })
      .expect(409);
  });

  it('rejects malformed ids with a 400 before touching the database', async () => {
    await api().get('/projects/not-an-id').set(auth(owner)).expect(400);
    await api().get('/projects/aaaaaaaaaaaa').set(auth(owner)).expect(400);
  });
});

describe('projects', () => {
  it('lists the projects you belong to, with members and their roles', async () => {
    const res = await api().get('/projects').set(auth(translator)).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ displayName: 'owner', role: 'owner' }),
        expect.objectContaining({
          displayName: 'translator',
          role: 'translator',
        }),
      ]),
    );
  });

  it('lets only owners change a project, and resets QC rules with {}', async () => {
    await api()
      .patch(`/projects/${projectId}`)
      .set(auth(translator))
      .send({ name: 'Mine' })
      .expect(403);
    const changed = await api()
      .patch(`/projects/${projectId}`)
      .set(auth(owner))
      .send({ description: 'Feature films', qcRules: { maxCpl: 37 } })
      .expect(200);
    expect(changed.body).toMatchObject({
      name: 'Films',
      description: 'Feature films',
      qcRules: { maxCpl: 37, maxCps: 17 },
    });

    const reset = await api()
      .patch(`/projects/${projectId}`)
      .set(auth(owner))
      .send({ qcRules: {} })
      .expect(200);
    expect(reset.body.qcRules.maxCpl).toBe(42);
  });

  it('validates QC rules', async () => {
    await api()
      .patch(`/projects/${projectId}`)
      .set(auth(owner))
      .send({ qcRules: { maxCps: 0 } })
      .expect(400);
    await api()
      .patch(`/projects/${projectId}`)
      .set(auth(owner))
      .send({ qcRules: { unknownRule: 1 } })
      .expect(400);
  });
});

describe('members', () => {
  it('only adds existing accounts, once, and only by owners', async () => {
    const add = (account: Account, email: string) =>
      api()
        .post(`/projects/${projectId}/members`)
        .set(auth(account))
        .send({ email, role: 'reviewer' });
    await add(translator, 'outsider@example.com').expect(403);
    await add(owner, 'nobody@example.com').expect(404);
    await add(owner, 'translator@example.com').expect(409);
  });

  it('never leaves a project without an owner', async () => {
    await api()
      .patch(`/projects/${projectId}/members/${owner.id}`)
      .set(auth(owner))
      .send({ role: 'reviewer' })
      .expect(400);
    await api()
      .delete(`/projects/${projectId}/members/${owner.id}`)
      .set(auth(owner))
      .expect(400);
  });

  it('lets owners change roles and members leave on their own', async () => {
    await api()
      .post(`/projects/${projectId}/members`)
      .set(auth(owner))
      .send({ email: 'outsider@example.com', role: 'translator' })
      .expect(201);

    await api()
      .patch(`/projects/${projectId}/members/${outsider.id}`)
      .set(auth(translator))
      .send({ role: 'owner' })
      .expect(403);
    const promoted = await api()
      .patch(`/projects/${projectId}/members/${outsider.id}`)
      .set(auth(owner))
      .send({ role: 'reviewer' })
      .expect(200);
    expect(promoted.body.members).toContainEqual(
      expect.objectContaining({ userId: outsider.id, role: 'reviewer' }),
    );

    await api()
      .delete(`/projects/${projectId}/members/${owner.id}`)
      .set(auth(translator))
      .expect(403);
    await api()
      .delete(`/projects/${projectId}/members/${outsider.id}`)
      .set(auth(outsider))
      .expect(204);
    await api().get(`/projects/${projectId}`).set(auth(outsider)).expect(404);
  });
});

describe('media, translations and cues', () => {
  let mediaId: string;
  let translationId: string;

  it('lets owners add media and lists it by group and order', async () => {
    await api()
      .post(`/projects/${projectId}/media`)
      .set(auth(translator))
      .send({ title: 'X' })
      .expect(403);
    for (const [title, group, order] of [
      ['Episode 2', 'Season 1', 2],
      ['Episode 1', 'Season 1', 1],
      ['Special', '', 0],
    ] as const) {
      await api()
        .post(`/projects/${projectId}/media`)
        .set(auth(owner))
        .send({ title, group, order })
        .expect(201);
    }
    const list = await api()
      .get(`/projects/${projectId}/media`)
      .set(auth(translator))
      .expect(200);
    expect(list.body.map((m: { title: string }) => m.title)).toEqual([
      'Special',
      'Episode 1',
      'Episode 2',
    ]);
    mediaId = list.body[1].id;
    await api()
      .get(`/projects/${projectId}/media`)
      .set(auth(outsider))
      .expect(404);
  });

  it('updates media without wiping fields that were not sent', async () => {
    const res = await api()
      .patch(`/media/${mediaId}`)
      .set(auth(owner))
      .send({ title: 'Pilot' })
      .expect(200);
    expect(res.body).toMatchObject({
      title: 'Pilot',
      group: 'Season 1',
      order: 1,
    });
    await api()
      .patch(`/media/${mediaId}`)
      .set(auth(translator))
      .send({ title: 'Mine' })
      .expect(403);
    await api().get(`/media/${mediaId}`).set(auth(outsider)).expect(404);
  });

  it('validates language tags', async () => {
    await api()
      .post(`/media/${mediaId}/translations`)
      .set(auth(owner))
      .send({ sourceLang: 'English', targetLang: 'es' })
      .expect(400);
    const created = await api()
      .post(`/media/${mediaId}/translations`)
      .set(auth(owner))
      .send({ sourceLang: 'en-GB', targetLang: 'es-419' })
      .expect(201);
    translationId = created.body.id;
  });

  it('creates and deletes cues, checking their timing', async () => {
    const add = (start: number, end: number, text = '') =>
      api()
        .post(`/translations/${translationId}/cues`)
        .set(auth(translator))
        .send({ start, end, source: 'Hi', text });
    await add(2000, 1000).expect(400);
    await add(-1, 1000).expect(400);
    await add(2000, 3000, 'Hola').expect(201);
    const first = await add(0, 1500).expect(201);
    expect(first.body).toMatchObject({
      version: 1,
      lock: null,
      lastEditedBy: { name: 'translator' },
    });

    const list = await api()
      .get(`/translations/${translationId}/cues`)
      .set(auth(translator))
      .expect(200);
    expect(list.body.map((c: { start: number }) => c.start)).toEqual([0, 2000]);

    await api()
      .delete(`/cues/${first.body.id}`)
      .set(auth(outsider))
      .expect(404);
    await api()
      .delete(`/cues/${first.body.id}`)
      .set(auth(translator))
      .expect(204);
    await api()
      .delete(`/cues/${first.body.id}`)
      .set(auth(translator))
      .expect(404);
  });

  it('reports progress per translation', async () => {
    const list = await api()
      .get(`/media/${mediaId}/translations`)
      .set(auth(translator))
      .expect(200);
    expect(list.body).toEqual([
      expect.objectContaining({
        sourceLang: 'en-GB',
        targetLang: 'es-419',
        status: 'in_progress',
        progress: { total: 1, translated: 1 },
      }),
    ]);
  });

  it('exports WebVTT, the original text and Windows line endings on request', async () => {
    const vtt = await api()
      .get(`/translations/${translationId}/export?format=vtt`)
      .set(auth(translator))
      .expect(200);
    expect(vtt.headers['content-type']).toMatch(/^text\/vtt/);
    expect(vtt.headers['content-disposition']).toMatch(/Pilot \(es-419\)\.vtt/);
    expect(vtt.text).toBe('WEBVTT\n\n00:00:02.000 --> 00:00:03.000\nHola\n');

    const source = await api()
      .get(
        `/translations/${translationId}/export?content=source&lineEnding=crlf`,
      )
      .set(auth(translator))
      .expect(200);
    expect(source.headers['content-disposition']).toMatch(
      /Pilot \(en-GB\)\.srt/,
    );
    expect(source.text).toBe('1\r\n00:00:02,000 --> 00:00:03,000\r\nHi\r\n');

    await api()
      .get(`/translations/${translationId}/export?format=docx`)
      .set(auth(translator))
      .expect(400);
  });

  it('lets only owners delete translations and media, with everything below them', async () => {
    await api()
      .delete(`/translations/${translationId}`)
      .set(auth(translator))
      .expect(403);
    await api().delete(`/media/${mediaId}`).set(auth(translator)).expect(403);
    await api().delete(`/media/${mediaId}`).set(auth(owner)).expect(204);
    await api().get(`/media/${mediaId}`).set(auth(owner)).expect(404);
    await api()
      .get(`/translations/${translationId}`)
      .set(auth(owner))
      .expect(404);
    await api()
      .get(`/translations/${translationId}/cues`)
      .set(auth(owner))
      .expect(404);
  });
});
