// SPDX-License-Identifier: AGPL-3.0-only
import { io, type Socket } from 'socket.io-client';
import { runAdminCommand } from '../src/admin/admin-cli.js';
import { auth, useTestApp } from './helpers.js';
import type { Account } from './helpers.js';

const testApp = useTestApp();
const { api, register } = testApp;

let owner: Account;
let translationId: string;
let cueId: string;
const sockets: Socket[] = [];

afterEach(() => sockets.splice(0).forEach((s) => s.close()));

async function watch(account: Account) {
  const socket = io(testApp.baseUrl, {
    auth: { token: account.token },
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  sockets.push(socket);
  const updates: string[] = [];
  socket.on('cue.updated', (cue: { text: string }) => updates.push(cue.text));
  /** The names in every presence list received, oldest first. */
  const presence: string[][] = [];
  socket.on(
    'presence',
    (event: { translationId: string; users: { name: string }[] }) => {
      if (event.translationId === translationId) {
        presence.push(event.users.map((user) => user.name));
      }
    },
  );
  const disconnected = new Promise<string>((resolve) =>
    socket.on('disconnect', (reason) => resolve(reason)),
  );
  expect(await socket.emitWithAck('subscribe', { translationId })).toEqual({
    ok: true,
  });
  return { socket, updates, presence, disconnected };
}

/** Waits for the last presence list to be `names`. */
async function present(presence: string[][], names: string[]) {
  for (let tries = 0; tries < 40; tries++) {
    if (JSON.stringify(presence.at(-1)) === JSON.stringify(names)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  expect(presence.at(-1)).toEqual(names);
}

async function edit(text: string) {
  await api().post(`/cues/${cueId}/lock`).set(auth(owner)).expect(200);
  const cue = await api()
    .get(`/translations/${translationId}/cues`)
    .set(auth(owner));
  const version = (cue.body as { id: string; version: number }[]).find(
    (c) => c.id === cueId,
  )!.version;
  await api()
    .patch(`/cues/${cueId}`)
    .set(auth(owner))
    .send({ version, text, release: true })
    .expect(200);
  await new Promise((resolve) => setTimeout(resolve, 150));
}

async function join(name: string) {
  const member = await register(name);
  const { body } = await api().get('/projects').set(auth(owner));
  const projectId = (body as { id: string; name: string }[]).find(
    (p) => p.name === 'Live',
  )!.id;
  await api()
    .post(`/projects/${projectId}/members`)
    .set(auth(owner))
    .send({ email: `${name}@example.com`, role: 'translator' })
    .expect(201);
  return { member, projectId };
}

beforeAll(async () => {
  owner = await register('owner');
  const project = await api()
    .post('/projects')
    .set(auth(owner))
    .send({ name: 'Live' })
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
  translationId = translation.body.id;
  const cue = await api()
    .post(`/translations/${translationId}/cues`)
    .set(auth(owner))
    .send({ start: 0, end: 1000, source: 'Hi', text: '' })
    .expect(201);
  cueId = cue.body.id;
});

it('stops sending a project to someone removed from it', async () => {
  const { member, projectId } = await join('removed');
  const { updates } = await watch(member);
  await edit('Before');
  await api()
    .delete(`/projects/${projectId}/members/${member.id}`)
    .set(auth(owner))
    .expect(204);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await edit('After');
  expect(updates).toEqual(['Before']);
});

it('closes the connections of someone who signs out everywhere', async () => {
  const { member } = await join('revoker');
  const { disconnected } = await watch(member);
  await api().post('/auth/sessions/revoke').set(auth(member)).expect(204);
  expect(await disconnected).toBe('io server disconnect');
});

it('closes the connections of a disabled account', async () => {
  const { member } = await join('troublemaker');
  const { disconnected } = await watch(member);
  await runAdminCommand(
    testApp.app(),
    ['users', 'disable', 'troublemaker@example.com'],
    () => undefined,
  );
  expect(await disconnected).toBe('io server disconnect');
});

describe('presence', () => {
  it('tells everyone who has the translation open, once per person', async () => {
    const { member } = await join('present');
    const mine = await watch(owner);
    await present(mine.presence, ['owner']);
    const theirs = await watch(member);
    await present(mine.presence, ['owner', 'present']);
    await present(theirs.presence, ['owner', 'present']);

    // A second tab does not count twice, and closing it keeps the person present.
    const secondTab = await watch(member);
    await present(mine.presence, ['owner', 'present']);
    secondTab.socket.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(mine.presence.at(-1)).toEqual(['owner', 'present']);

    theirs.socket.close();
    await present(mine.presence, ['owner']);
  });

  it('drops people who stop watching or lose access', async () => {
    const { member, projectId } = await join('leaver');
    const mine = await watch(owner);
    const theirs = await watch(member);
    await present(mine.presence, ['leaver', 'owner']);

    await theirs.socket.emitWithAck('unsubscribe', { translationId });
    await present(mine.presence, ['owner']);

    await theirs.socket.emitWithAck('subscribe', { translationId });
    await present(mine.presence, ['leaver', 'owner']);
    await api()
      .delete(`/projects/${projectId}/members/${member.id}`)
      .set(auth(owner))
      .expect(204);
    await present(mine.presence, ['owner']);
  });

  it('only announces translations the socket was watching', async () => {
    const { member } = await join('outsider');
    const mine = await watch(owner);
    await present(mine.presence, ['owner']);
    const received = mine.presence.length;
    const socket = io(testApp.baseUrl, {
      auth: { token: member.token },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    sockets.push(socket);
    await socket.emitWithAck('unsubscribe', { translationId });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(mine.presence).toHaveLength(received);
  });
});
