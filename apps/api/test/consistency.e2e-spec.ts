// SPDX-License-Identifier: AGPL-3.0-only
import { Types } from 'mongoose';
import { TranslationAccessService } from '../src/translations/translation-access.service.js';
import { auth, PASSWORD, useTestApp } from './helpers.js';
import type { Account } from './helpers.js';

const { api, db, get, register } = useTestApp({
  ALLOW_REGISTRATION: 'false',
});

const srt = (count: number, label: string) =>
  Buffer.from(
    Array.from({ length: count }, (_, i) => {
      const start = i * 2;
      const time = (s: number) => `00:00:${String(s).padStart(2, '0')},000`;
      return `${i + 1}\n${time(start)} --> ${time(start + 1)}\n${label} ${i + 1}\n`;
    }).join('\n'),
  );

let owner: Account;
let reviewer: Account;
let projectId: string;

async function newTranslation() {
  const media = await api()
    .post(`/projects/${projectId}/media`)
    .set(auth(owner))
    .send({ title: `Episode ${Math.random()}` })
    .expect(201);
  const translation = await api()
    .post(`/media/${media.body.id}/translations`)
    .set(auth(owner))
    .send({ sourceLang: 'en', targetLang: 'es' })
    .expect(201);
  return {
    mediaId: media.body.id as string,
    translationId: translation.body.id as string,
  };
}

const importFile = (translationId: string, file: Buffer, account = owner) =>
  api()
    .post(`/translations/${translationId}/import`)
    .set(auth(account))
    .attach('file', file, 'episode.srt');

const cues = async (translationId: string) =>
  (
    await api()
      .get(`/translations/${translationId}/cues`)
      .set(auth(owner))
      .expect(200)
  ).body as { id: string; source: string }[];

const count = (collection: string, filter: Record<string, unknown> = {}) =>
  db().collection(collection).countDocuments(filter);

async function orphans() {
  const [media, translations, cuesLeft, invitations] = await Promise.all([
    db()
      .collection('media')
      .aggregate([
        {
          $lookup: {
            from: 'projects',
            localField: 'project',
            foreignField: '_id',
            as: 'parent',
          },
        },
        { $match: { parent: { $size: 0 } } },
      ])
      .toArray(),
    db()
      .collection('translations')
      .aggregate([
        {
          $lookup: {
            from: 'media',
            localField: 'media',
            foreignField: '_id',
            as: 'parent',
          },
        },
        { $match: { parent: { $size: 0 } } },
      ])
      .toArray(),
    db()
      .collection('cues')
      .aggregate([
        {
          $lookup: {
            from: 'translations',
            localField: 'translation',
            foreignField: '_id',
            as: 'parent',
          },
        },
        { $match: { parent: { $size: 0 } } },
      ])
      .toArray(),
    db()
      .collection('invitations')
      .aggregate([
        {
          $lookup: {
            from: 'projects',
            localField: 'project',
            foreignField: '_id',
            as: 'parent',
          },
        },
        { $match: { parent: { $size: 0 } } },
      ])
      .toArray(),
  ]);
  return {
    media: media.length,
    translations: translations.length,
    cues: cuesLeft.length,
    invitations: invitations.length,
  };
}

beforeAll(async () => {
  owner = await register('owner');
  const project = await api()
    .post('/projects')
    .set(auth(owner))
    .send({ name: 'Concurrency' })
    .expect(201);
  projectId = project.body.id;
  const invitation = await api()
    .post(`/projects/${projectId}/invitations`)
    .set(auth(owner))
    .send({ role: 'reviewer' })
    .expect(201);
  const signup = await api()
    .post('/auth/register')
    .send({
      email: 'reviewer@example.com',
      displayName: 'reviewer',
      password: PASSWORD,
      inviteToken: invitation.body.token,
    })
    .expect(201);
  reviewer = { token: signup.body.accessToken, id: signup.body.user.id };
});

afterEach(async () => {
  expect(await orphans()).toEqual({
    media: 0,
    translations: 0,
    cues: 0,
    invitations: 0,
  });
});

describe('importing subtitles', () => {
  it('replaces everything at once when two imports race', async () => {
    const { translationId } = await newTranslation();
    const results = await Promise.all([
      importFile(translationId, srt(30, 'A')),
      importFile(translationId, srt(20, 'B')),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const sources = (await cues(translationId)).map((cue) => cue.source[0]);
    expect([30, 20]).toContain(sources.length);
    expect(new Set(sources).size).toBe(1);
  });

  it('never lets a lock and an import both win', async () => {
    const { translationId } = await newTranslation();
    for (let round = 0; round < 8; round++) {
      await importFile(translationId, srt(5, `R${round}`)).expect(200);
      const [first] = await cues(translationId);
      const [lock, imported] = await Promise.all([
        api().post(`/cues/${first.id}/lock`).set(auth(reviewer)),
        importFile(translationId, srt(5, `N${round}`)),
      ]);
      expect([lock.status, imported.status]).not.toEqual([200, 200]);
      if (lock.status === 200) {
        expect(imported.status).toBe(409);
        expect((await cues(translationId)).map((c) => c.id)).toContain(
          first.id,
        );
        await api()
          .delete(`/cues/${first.id}/lock`)
          .set(auth(reviewer))
          .expect(200);
      } else {
        expect(imported.status).toBe(200);
        expect(lock.status).toBe(404);
      }
    }
  });

  it('leaves the old subtitles alone when the file is rejected', async () => {
    const { translationId } = await newTranslation();
    await importFile(translationId, srt(3, 'Old')).expect(200);
    await importFile(translationId, Buffer.from('not subtitles')).expect(400);
    expect((await cues(translationId)).map((c) => c.source)).toEqual([
      'Old 1',
      'Old 2',
      'Old 3',
    ]);
  });

  it('refuses to import into a translation that left progress meanwhile', async () => {
    const { translationId } = await newTranslation();
    await importFile(translationId, srt(3, 'Old')).expect(200);
    const [status, imported] = await Promise.all([
      api()
        .post(`/translations/${translationId}/status`)
        .set(auth(owner))
        .send({ status: 'in_review' }),
      importFile(translationId, srt(4, 'New')),
    ]);
    expect(status.status).toBe(200);
    const sources = (await cues(translationId)).map((c) => c.source);
    if (imported.status === 200) {
      expect(sources).toHaveLength(4);
    } else {
      expect(imported.status).toBe(403);
      expect(sources).toEqual(['Old 1', 'Old 2', 'Old 3']);
    }
  });
});

describe('editing cues', () => {
  it('never saves or deletes a cue once the translation is approved meanwhile', async () => {
    const { translationId } = await newTranslation();
    await importFile(translationId, srt(2, 'Old')).expect(200);
    await api()
      .post(`/translations/${translationId}/status`)
      .set(auth(owner))
      .send({ status: 'in_review' })
      .expect(200);
    const [first, second] = (
      await api()
        .get(`/translations/${translationId}/cues`)
        .set(auth(owner))
        .expect(200)
    ).body as { id: string; version: number; text: string }[];
    await api().post(`/cues/${first.id}/lock`).set(auth(reviewer)).expect(200);

    // The approval lands right after the edit passed its access check.
    const access = get(TranslationAccessService);
    const check = access.cue.bind(access);
    const approve = (status: string) =>
      db()
        .collection('translations')
        .updateOne(
          { _id: new Types.ObjectId(translationId) },
          { $set: { status } },
        );
    const spy = vi.spyOn(access, 'cue').mockImplementation(async (...args) => {
      const context = await check(...args);
      await approve('approved');
      return context;
    });
    try {
      await api()
        .patch(`/cues/${first.id}`)
        .set(auth(reviewer))
        .send({ version: first.version, text: 'Too late' })
        .expect(403);
      await approve('in_review');
      await api().delete(`/cues/${second.id}`).set(auth(reviewer)).expect(403);
    } finally {
      spy.mockRestore();
    }
    const after = (
      await api()
        .get(`/translations/${translationId}/cues`)
        .set(auth(owner))
        .expect(200)
    ).body as { id: string; text: string }[];
    expect(after.map((cue) => [cue.id, cue.text])).toEqual([
      [first.id, ''],
      [second.id, ''],
    ]);
  });
});

describe('deleting', () => {
  it('leaves nothing behind when a translation is created while its media is deleted', async () => {
    for (let round = 0; round < 5; round++) {
      const { mediaId, translationId } = await newTranslation();
      await importFile(translationId, srt(10, 'X')).expect(200);
      const [created, deleted] = await Promise.all([
        api()
          .post(`/media/${mediaId}/translations`)
          .set(auth(owner))
          .send({ sourceLang: 'en', targetLang: 'fr' }),
        api().delete(`/media/${mediaId}`).set(auth(owner)),
      ]);
      expect(deleted.status).toBe(204);
      expect([201, 404]).toContain(created.status);
      expect(
        await count('translations', { sourceLang: 'en', targetLang: 'fr' }),
      ).toBe(0);
    }
  });

  it('deletes a project with everything in it', async () => {
    const project = await api()
      .post('/projects')
      .set(auth(owner))
      .send({ name: 'Short-lived' })
      .expect(201);
    const media = await api()
      .post(`/projects/${project.body.id}/media`)
      .set(auth(owner))
      .send({ title: 'Pilot' })
      .expect(201);
    const translation = await api()
      .post(`/media/${media.body.id}/translations`)
      .set(auth(owner))
      .send({ sourceLang: 'en', targetLang: 'es' })
      .expect(201);
    await importFile(translation.body.id, srt(6, 'Y')).expect(200);
    await api()
      .post(`/projects/${project.body.id}/invitations`)
      .set(auth(owner))
      .send({ role: 'translator' })
      .expect(201);

    const [mediaCreated, deleted] = await Promise.all([
      api()
        .post(`/projects/${project.body.id}/media`)
        .set(auth(owner))
        .send({ title: 'Racing' }),
      api().delete(`/projects/${project.body.id}`).set(auth(owner)),
    ]);
    expect(deleted.status).toBe(204);
    expect([201, 404]).toContain(mediaCreated.status);
    expect(await count('media', { title: { $in: ['Pilot', 'Racing'] } })).toBe(
      0,
    );
  });
});

describe('signing up with an invitation', () => {
  it('creates exactly one account when two people race for a single-use link', async () => {
    const { body } = await api()
      .post(`/projects/${projectId}/invitations`)
      .set(auth(owner))
      .send({ role: 'translator', maxUses: 1 })
      .expect(201);
    const signUp = (name: string) =>
      api()
        .post('/auth/register')
        .send({
          email: `${name}@example.com`,
          displayName: name,
          password: PASSWORD,
          inviteToken: body.token,
        });
    const results = await Promise.all([signUp('ana'), signUp('bea')]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 404,
    ]);
    const loser = results[0].status === 404 ? 'ana' : 'bea';
    expect(await count('users', { email: `${loser}@example.com` })).toBe(0);
    const winner = results.find((r) => r.status === 201)!;
    expect(winner.body.projectId).toBe(projectId);
  });

  it('keeps the invitation when the email is already taken', async () => {
    const { body } = await api()
      .post(`/projects/${projectId}/invitations`)
      .set(auth(owner))
      .send({ role: 'translator', maxUses: 1 })
      .expect(201);
    await api()
      .post('/auth/register')
      .send({
        email: 'owner@example.com',
        displayName: 'Copy',
        password: PASSWORD,
        inviteToken: body.token,
      })
      .expect(409);
    await api().get(`/invitations/${body.token}`).expect(200);
  });
});

describe('changing members', () => {
  it('never leaves a project without an owner when owners demote each other at once', async () => {
    const project = await api()
      .post('/projects')
      .set(auth(owner))
      .send({ name: 'Two owners' })
      .expect(201);
    const id = project.body.id as string;
    await api()
      .post(`/projects/${id}/members`)
      .set(auth(owner))
      .send({ email: 'reviewer@example.com', role: 'owner' })
      .expect(201);
    const results = await Promise.all([
      api()
        .patch(`/projects/${id}/members/${reviewer.id}`)
        .set(auth(owner))
        .send({ role: 'translator' }),
      api()
        .patch(`/projects/${id}/members/${owner.id}`)
        .set(auth(reviewer))
        .send({ role: 'translator' }),
    ]);
    const statuses = results.map((r) => r.status).sort((a, b) => a - b);
    expect([
      [200, 400],
      [200, 403],
    ]).toContainEqual(statuses);
    const members = (await db()
      .collection('projects')
      .findOne({ name: 'Two owners' }))!.members as {
      role: string;
    }[];
    expect(members.filter((m) => m.role === 'owner')).toHaveLength(1);
  });

  it('keeps every member when several join and change at once', async () => {
    const project = await api()
      .post('/projects')
      .set(auth(owner))
      .send({ name: 'Busy' })
      .expect(201);
    const id = project.body.id as string;
    const { body } = await api()
      .post(`/projects/${id}/invitations`)
      .set(auth(owner))
      .send({ role: 'translator' })
      .expect(201);
    const people = ['p1', 'p2', 'p3', 'p4'];
    const results = await Promise.all([
      ...people.map((name) =>
        api()
          .post('/auth/register')
          .send({
            email: `${name}@example.com`,
            displayName: name,
            password: PASSWORD,
            inviteToken: body.token,
          }),
      ),
      api()
        .patch(`/projects/${id}`)
        .set(auth(owner))
        .send({ description: 'Renamed meanwhile' }),
      api()
        .post(`/projects/${id}/members`)
        .set(auth(owner))
        .send({ email: 'reviewer@example.com', role: 'reviewer' }),
    ]);
    expect(results.map((r) => r.status)).toEqual([
      201, 201, 201, 201, 200, 201,
    ]);
    const stored = (await db()
      .collection('projects')
      .findOne({ name: 'Busy' }))!;
    expect(stored.description).toBe('Renamed meanwhile');
    expect(stored.members).toHaveLength(6);
  });
});
