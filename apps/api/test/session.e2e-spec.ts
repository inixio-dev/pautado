// SPDX-License-Identifier: AGPL-3.0-only
import { io } from 'socket.io-client';
import { PASSWORD, useTestApp } from './helpers.js';

const testApp = useTestApp({
  PUBLIC_URL: 'https://pautado.example',
  TRUST_PROXY: '1',
  INSTANCE_OPERATOR: 'Example Operator',
  INSTANCE_CONTACT_EMAIL: 'privacy@pautado.example',
});
const { api, raw, db } = testApp;

const sessionCookie = (headers: Record<string, unknown>) =>
  ((headers['set-cookie'] as string[] | undefined) ?? []).find((c) =>
    c.startsWith('pautado_session='),
  );

describe('cookie sessions', () => {
  let cookie: string;

  beforeAll(async () => {
    const res = await api()
      .post('/auth/register')
      .send({
        email: 'cookie@example.com',
        displayName: 'Cookie',
        password: PASSWORD,
      })
      .expect(201);
    const header = sessionCookie(res.headers)!;
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/Secure/);
    expect(header).toMatch(/SameSite=Lax/);
    expect(header).toMatch(/Max-Age=\d+/);
    cookie = header.split(';')[0];
  });

  it('signs in with the cookie alone', async () => {
    const me = await raw().get('/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body.email).toBe('cookie@example.com');
    const login = await api()
      .post('/auth/login')
      .send({ email: 'cookie@example.com', password: PASSWORD })
      .expect(200);
    expect(sessionCookie(login.headers)).toBeDefined();
  });

  it('refuses cookie writes without the CSRF header', async () => {
    await raw()
      .post('/projects')
      .set('Cookie', cookie)
      .send({ name: 'Forged' })
      .expect(403);
    await raw()
      .post('/projects')
      .set('Cookie', cookie)
      .set('x-csrf-protection', '1')
      .send({ name: 'Allowed' })
      .expect(201);
    expect(
      await db().collection('projects').countDocuments({ name: 'Forged' }),
    ).toBe(0);
  });

  it('refuses public writes without the CSRF header', async () => {
    await raw()
      .post('/auth/login')
      .send({ email: 'cookie@example.com', password: PASSWORD })
      .expect(403);
  });

  it('lets API clients with a bearer token write without the header', async () => {
    const { body } = await api()
      .post('/auth/login')
      .send({ email: 'cookie@example.com', password: PASSWORD })
      .expect(200);
    await raw()
      .post('/projects')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ name: 'Script' })
      .expect(201);
  });

  it('connects in real time with the cookie from an allowed origin only', async () => {
    const connect = (origin: string) =>
      new Promise<string>((resolve) => {
        const socket = io(testApp.baseUrl, {
          transports: ['websocket'],
          forceNew: true,
          reconnection: false,
          extraHeaders: { Cookie: cookie, Origin: origin },
        });
        socket.on('connect', () => {
          void socket
            .emitWithAck('subscribe', {
              translationId: '000000000000000000000000',
            })
            .then((ack: { error?: string }) => resolve(ack.error ?? 'ok'))
            .finally(() => socket.close());
        });
        socket.on('connect_error', () => {
          socket.close();
          resolve('refused');
        });
      });
    expect(await connect('https://pautado.example')).toBe(
      'Translation not found',
    );
    expect(await connect('https://evil.example')).toBe('refused');
  });

  it('clears the cookie on logout', async () => {
    const res = await api()
      .post('/auth/logout')
      .set('Cookie', cookie)
      .expect(204);
    expect(sessionCookie(res.headers)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

describe('the instance', () => {
  it('describes who runs it', async () => {
    const { body } = await api().get('/instance').expect(200);
    expect(body).toEqual({
      publicUrl: 'https://pautado.example',
      operator: 'Example Operator',
      contactEmail: 'privacy@pautado.example',
      legalNotice: null,
      dataLocation: null,
      registrationOpen: true,
      passwordReset: false,
      version: expect.stringMatching(/^\d+\.\d+\.\d+/),
      sourceCodeUrl: expect.stringMatching(
        /^https:\/\/github\.com\/inixio-dev\/pautado\/tree\/v\d+\.\d+\.\d+/,
      ),
    });
  });

  it('reports a healthy database', async () => {
    await api().get('/health').expect(200, { status: 'ok' });
  });

  it('takes the client address from the proxy', async () => {
    const res = await raw()
      .get('/health')
      .set('X-Forwarded-For', '203.0.113.7');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
