// SPDX-License-Identifier: AGPL-3.0-only
import { auth, PASSWORD, useTestApp } from './helpers.js';
import type { Account } from './helpers.js';

const { api, register } = useTestApp({ ALLOW_REGISTRATION: 'false' });

let owner: Account;
let projectId: string;

const invite = (body: object, account = owner) =>
  api()
    .post(`/projects/${projectId}/invitations`)
    .set(auth(account))
    .send(body);

const signUp = (name: string, inviteToken?: string) =>
  api()
    .post('/auth/register')
    .send({
      email: `${name}@example.com`,
      displayName: name,
      password: PASSWORD,
      ...(inviteToken === undefined ? {} : { inviteToken }),
    });

beforeAll(async () => {
  owner = await register('owner');
  const project = await api()
    .post('/projects')
    .set(auth(owner))
    .send({ name: 'Doctor Who' })
    .expect(201);
  projectId = project.body.id;
});

describe('invitations', () => {
  it('lets owners create a link and shows its token only once', async () => {
    const res = await invite({ role: 'reviewer', maxUses: 2 }).expect(201);
    expect(res.body).toMatchObject({
      role: 'reviewer',
      maxUses: 2,
      uses: 0,
      projectId,
      createdBy: { userId: owner.id, name: 'owner' },
      token: expect.stringMatching(/^[\w-]{32}$/),
    });
    const days = (Date.parse(res.body.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);

    const list = await api()
      .get(`/projects/${projectId}/invitations`)
      .set(auth(owner))
      .expect(200);
    expect(list.body).toEqual([expect.objectContaining({ id: res.body.id })]);
    expect(list.body[0]).not.toHaveProperty('token');
    expect(list.body[0]).not.toHaveProperty('tokenHash');
  });

  it('validates the options', async () => {
    await invite({ role: 'admin' }).expect(400);
    await invite({ role: 'translator', expiresInDays: 31 }).expect(400);
    await invite({ role: 'translator', maxUses: 0 }).expect(400);
  });

  it('shows anyone with the link what they are invited to', async () => {
    const { body } = await invite({ role: 'translator' }).expect(201);
    const preview = await api().get(`/invitations/${body.token}`).expect(200);
    expect(preview.body).toEqual({
      projectName: 'Doctor Who',
      role: 'translator',
      invitedBy: 'owner',
      expiresAt: body.expiresAt,
    });
  });

  it('answers the same for malformed, unknown and revoked tokens', async () => {
    const { body } = await invite({ role: 'translator' }).expect(201);
    await api()
      .delete(`/projects/${projectId}/invitations/${body.id}`)
      .set(auth(owner))
      .expect(204);
    for (const token of ['short', 'A'.repeat(32), body.token]) {
      const res = await api().get(`/invitations/${token}`).expect(404);
      expect(res.body.message).toMatch(/not valid or has expired/);
    }
    await api()
      .delete(`/projects/${projectId}/invitations/${body.id}`)
      .set(auth(owner))
      .expect(404);
  });

  it('lets a new person sign up with the link although registration is closed', async () => {
    await signUp('nobody').expect(403);
    const { body } = await invite({ role: 'reviewer' }).expect(201);
    const res = await signUp('ana', body.token).expect(201);
    expect(res.body).toMatchObject({ projectId, user: { name: 'ana' } });

    const projects = await api()
      .get('/projects')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
    expect(projects.body[0].members).toContainEqual(
      expect.objectContaining({ displayName: 'ana', role: 'reviewer' }),
    );
  });

  it('refuses sign-ups with a bad link and keeps the email free', async () => {
    await signUp('mallory', 'A'.repeat(32)).expect(404);
    const { body } = await invite({ role: 'translator' }).expect(201);
    await signUp('mallory', body.token).expect(201);
  });

  it('lets people with an account join, once', async () => {
    const bea = await signUp(
      'bea',
      (await invite({ role: 'translator', maxUses: 1 })).body.token,
    )
      .expect(201)
      .then((res) => ({ token: res.body.accessToken, id: res.body.user.id }));
    const { body } = await invite({ role: 'reviewer', maxUses: 1 }).expect(201);
    const carlos = await signUp(
      'carlos',
      (await invite({ role: 'translator' })).body.token,
    )
      .expect(201)
      .then((res) => ({ token: res.body.accessToken, id: res.body.user.id }));

    await api()
      .delete(`/projects/${projectId}/members/${carlos.id}`)
      .set(auth(carlos))
      .expect(204);
    const joined = await api()
      .post(`/invitations/${body.token}/accept`)
      .set(auth(carlos))
      .expect(200);
    expect(joined.body.members).toContainEqual(
      expect.objectContaining({ userId: carlos.id, role: 'reviewer' }),
    );

    await api()
      .post(`/invitations/${body.token}/accept`)
      .set(auth(carlos))
      .expect(404);
    await api()
      .post(`/invitations/${body.token}/accept`)
      .set(auth(bea))
      .expect(404);
  });

  it('does not use up a link when a member opens it again', async () => {
    const { body } = await invite({ role: 'owner', maxUses: 1 }).expect(201);
    const res = await api()
      .post(`/invitations/${body.token}/accept`)
      .set(auth(owner))
      .expect(200);
    expect(res.body.id).toBe(projectId);
    const list = await api()
      .get(`/projects/${projectId}/invitations`)
      .set(auth(owner))
      .expect(200);
    expect(list.body.find((i: { id: string }) => i.id === body.id).uses).toBe(
      0,
    );
  });

  it('needs a signed-in user to accept', async () => {
    const { body } = await invite({ role: 'translator' }).expect(201);
    await api().post(`/invitations/${body.token}/accept`).expect(401);
  });

  it('keeps invitations to owners', async () => {
    const reviewer = await signUp(
      'dana',
      (await invite({ role: 'reviewer' })).body.token,
    )
      .expect(201)
      .then((res) => ({ token: res.body.accessToken, id: res.body.user.id }));
    await invite({ role: 'translator' }, reviewer).expect(403);
    await api()
      .get(`/projects/${projectId}/invitations`)
      .set(auth(reviewer))
      .expect(403);
    const outsider = await signUp(
      'eve',
      (await invite({ role: 'translator' })).body.token,
    ).then((res) => ({ token: res.body.accessToken, id: res.body.user.id }));
    const other = await api()
      .post('/projects')
      .set(auth(outsider))
      .send({ name: 'Other' })
      .expect(201);
    const { body } = await invite({ role: 'translator' }).expect(201);
    await api()
      .delete(`/projects/${other.body.id}/invitations/${body.id}`)
      .set(auth(outsider))
      .expect(404);
  });

  it('removes the invitations of a deleted project', async () => {
    const { body } = await invite({ role: 'translator' }).expect(201);
    await api().delete(`/projects/${projectId}`).set(auth(owner)).expect(204);
    await api().get(`/invitations/${body.token}`).expect(404);
  });
});
