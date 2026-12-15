// SPDX-License-Identifier: AGPL-3.0-only
import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import type { App } from 'supertest/types.js';

export interface Account {
  token: string;
  id: string;
}

export const auth = (account: Account) => ({
  Authorization: `Bearer ${account.token}`,
});

export const PASSWORD = 'correct horse battery';

export function useTestApp(env: Record<string, string> = {}) {
  let mongo: MongoMemoryReplSet | undefined;
  let app: INestApplication<App> | undefined;
  let baseUrl = '';

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri('pautado'),
      JWT_SECRET: 'test-secret-that-is-long-enough-1234567890',
      ALLOW_REGISTRATION: 'true',
      CUE_LOCK_TTL_SECONDS: '60',
      LOG_LEVEL: 'silent',
      ...env,
    });
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/setup.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0);
    baseUrl = await app.getUrl();
  }, 300_000);

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  const raw = () => {
    if (!app) throw new Error('The app has not started');
    return request(app.getHttpServer());
  };

  const api = () => {
    const client = raw();
    return {
      get: (url: string) => client.get(url),
      post: (url: string) => client.post(url).set('x-csrf-protection', '1'),
      patch: (url: string) => client.patch(url).set('x-csrf-protection', '1'),
      put: (url: string) => client.put(url).set('x-csrf-protection', '1'),
      delete: (url: string) => client.delete(url).set('x-csrf-protection', '1'),
    };
  };

  return {
    api,
    raw,
    app: () => {
      if (!app) throw new Error('The app has not started');
      return app;
    },
    get: <T>(token: abstract new (...args: never[]) => T): T => {
      if (!app) throw new Error('The app has not started');
      return app.get(token);
    },
    db: () => {
      if (!app) throw new Error('The app has not started');
      return app.get<Connection>(getConnectionToken());
    },
    get baseUrl() {
      return baseUrl;
    },
    register: async (name: string): Promise<Account> => {
      const res = await api()
        .post('/auth/register')
        .send({
          email: `${name}@example.com`,
          displayName: name,
          password: PASSWORD,
        })
        .expect(201);
      return { token: res.body.accessToken, id: res.body.user.id };
    },
  };
}
