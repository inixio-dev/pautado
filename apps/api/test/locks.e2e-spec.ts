// SPDX-License-Identifier: AGPL-3.0-only
import { auth, useTestApp } from './helpers.js';
import type { Account } from './helpers.js';

const { api, register } = useTestApp({ CUE_LOCK_TTL_SECONDS: '1' });

const SRT = Buffer.from(
  '1\n00:00:01,000 --> 00:00:02,000\nOne\n\n2\n00:00:03,000 --> 00:00:04,000\nTwo\n',
);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let ana: Account;
let ben: Account;
let reviewer: Account;
let translationId: string;
let cueIds: string[];

beforeAll(async () => {
  [ana, ben, reviewer] = await Promise.all(
    ['ana', 'ben', 'reviewer'].map(register),
  );
  const project = await api()
    .post('/projects')
    .set(auth(reviewer))
    .send({ name: 'Locks' })
    .expect(201);
  for (const email of ['ana@example.com', 'ben@example.com']) {
    await api()
      .post(`/projects/${project.body.id}/members`)
      .set(auth(reviewer))
      .send({ email, role: 'translator' })
      .expect(201);
  }
  const media = await api()
    .post(`/projects/${project.body.id}/media`)
    .set(auth(reviewer))
    .send({ title: 'Short' })
    .expect(201);
  const translation = await api()
    .post(`/media/${media.body.id}/translations`)
    .set(auth(reviewer))
    .send({ sourceLang: 'en', targetLang: 'es' })
    .expect(201);
  translationId = translation.body.id;
  await api()
    .post(`/translations/${translationId}/import`)
    .set(auth(reviewer))
    .attach('file', SRT, 'a.srt')
    .expect(200);
  const cues = await api()
    .get(`/translations/${translationId}/cues`)
    .set(auth(ana))
    .expect(200);
  cueIds = cues.body.map((c: { id: string }) => c.id);
});

describe('cue locks', () => {
  it('frees a cue when its editor stops renewing the lock', async () => {
    const [cue] = cueIds;
    await api().post(`/cues/${cue}/lock`).set(auth(ana)).expect(200);
    await api().post(`/cues/${cue}/lock`).set(auth(ben)).expect(409);

    await sleep(1200);
    const listed = await api()
      .get(`/translations/${translationId}/cues`)
      .set(auth(ben))
      .expect(200);
    expect(listed.body[0].lock).toBeNull();

    const taken = await api()
      .post(`/cues/${cue}/lock`)
      .set(auth(ben))
      .expect(200);
    expect(taken.body.lock.name).toBe('ben');

    const late = await api()
      .patch(`/cues/${cue}`)
      .set(auth(ana))
      .send({ version: 1, text: 'Uno' })
      .expect(409);
    expect(late.body.message).toMatch(/Lock the cue/);
    await api().delete(`/cues/${cue}/lock`).set(auth(ben)).expect(200);
  });

  it('extends the lock on every save', async () => {
    const [, cue] = cueIds;
    await api().post(`/cues/${cue}/lock`).set(auth(ana)).expect(200);
    await sleep(700);
    await api()
      .patch(`/cues/${cue}`)
      .set(auth(ana))
      .send({ version: 1, text: 'Do' })
      .expect(200);
    await sleep(700);
    await api()
      .patch(`/cues/${cue}`)
      .set(auth(ana))
      .send({ version: 2, text: 'Dos' })
      .expect(200);
  });

  it('lets reviewers release locks held by others, but not translators', async () => {
    const [, cue] = cueIds;
    await api().post(`/cues/${cue}/lock`).set(auth(ana)).expect(200);
    await api().delete(`/cues/${cue}/lock`).set(auth(ben)).expect(409);
    await api().delete(`/cues/${cue}`).set(auth(ben)).expect(409);
    const released = await api()
      .delete(`/cues/${cue}/lock`)
      .set(auth(reviewer))
      .expect(200);
    expect(released.body.lock).toBeNull();
  });

  it('does not replace the cues while someone else is editing one', async () => {
    const [cue] = cueIds;
    await api().post(`/cues/${cue}/lock`).set(auth(ana)).expect(200);
    await api()
      .post(`/translations/${translationId}/import`)
      .set(auth(reviewer))
      .attach('file', SRT, 'a.srt')
      .expect(409);
    await api().delete(`/cues/${cue}/lock`).set(auth(ana)).expect(200);

    const res = await api()
      .post(`/translations/${translationId}/import`)
      .set(auth(reviewer))
      .attach('file', SRT, 'a.srt')
      .expect(200);
    expect(res.body.imported).toBe(2);
    const cues = await api()
      .get(`/translations/${translationId}/cues`)
      .set(auth(ana))
      .expect(200);
    expect(cues.body).toHaveLength(2);
    expect(cues.body.every((c: { text: string }) => c.text === '')).toBe(true);
  });
});
