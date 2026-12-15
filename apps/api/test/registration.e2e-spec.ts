// SPDX-License-Identifier: AGPL-3.0-only
import { PASSWORD, useTestApp } from './helpers.js';

const { api } = useTestApp({ ALLOW_REGISTRATION: 'false' });

const registerAs = (email: string, password = PASSWORD) =>
  api()
    .post('/auth/register')
    .send({ email, displayName: email.split('@')[0], password });

describe('registration on a closed server', () => {
  it('validates the form before anything else', async () => {
    const short = await registerAs('admin@example.com', 'short').expect(400);
    expect(short.body.message).toEqual([expect.stringMatching(/password/)]);
    await registerAs('not-an-email').expect(400);
    await api()
      .post('/auth/register')
      .send({
        email: 'admin@example.com',
        displayName: 'Admin',
        password: PASSWORD,
        role: 'owner',
      })
      .expect(400);
  });

  it('lets the first account in, so a new server can be set up', async () => {
    const before = await api().get('/instance').expect(200);
    expect(before.body.registrationOpen).toBe(true);
    const res = await registerAs('admin@example.com').expect(201);
    expect(res.body).toMatchObject({
      accessToken: expect.any(String),
      expiresIn: 43200,
      user: { name: 'admin' },
    });
  });

  it('refuses everyone after that', async () => {
    const res = await registerAs('someone@example.com').expect(403);
    expect(res.body.message).toMatch(/closed/);
    const after = await api().get('/instance').expect(200);
    expect(after.body.registrationOpen).toBe(false);
  });

  it('limits login attempts per client', async () => {
    const attempt = () =>
      api()
        .post('/auth/login')
        .send({ email: 'admin@example.com', password: 'guess guess guess' });
    for (let i = 0; i < 10; i++) {
      await attempt().expect(401);
    }
    await attempt().expect(429);
  });
});
