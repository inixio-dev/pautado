// SPDX-License-Identifier: AGPL-3.0-only
import { createReadStream, existsSync, statSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const root = new URL('..', import.meta.url).pathname;
const webRoot = join(root, 'apps/web/dist/web/browser');
const apiPort = Number(process.env.E2E_API_PORT ?? 3310);
const webPort = Number(process.env.E2E_WEB_PORT ?? 4310);

for (const path of [
  join(root, 'dist/apps/api/main.js'),
  join(webRoot, 'index.html'),
]) {
  if (!existsSync(path)) {
    console.error(`Missing ${path}. Build the API and the web app first.`);
    process.exit(1);
  }
}

const mongo = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: 'wiredTiger' },
});
const env = {
  MONGODB_URI: mongo.getUri('pautado-e2e'),
  JWT_SECRET: 'browser-tests-secret-browser-tests-secret',
  PORT: String(apiPort),
  PUBLIC_URL: `http://localhost:${webPort}`,
  MAIL_TRANSPORT: 'log',
  LOG_LEVEL: 'warn',
  INSTANCE_OPERATOR: 'Browser tests',
  INSTANCE_CONTACT_EMAIL: 'operator@example.com',
};
writeFileSync(join(root, 'e2e/.env.state.json'), JSON.stringify(env));
Object.assign(process.env, { NODE_ENV: 'test' }, env);
await import(join(root, 'dist/apps/api/main.js'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io/')
  ) {
    const path = url.pathname.startsWith('/api/')
      ? url.pathname.slice(4) + url.search
      : url.pathname + url.search;
    const upstream = request(
      { port: apiPort, path, method: req.method, headers: req.headers },
      (response) => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
      },
    );
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
    return;
  }
  let file = normalize(join(webRoot, decodeURIComponent(url.pathname)));
  if (
    !file.startsWith(webRoot) ||
    !existsSync(file) ||
    statSync(file).isDirectory()
  ) {
    file = join(webRoot, 'index.html');
  }
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'content-security-policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'",
  });
  createReadStream(file).pipe(res);
});

server.on('upgrade', (req, socket, head) => {
  const upstream = connect(apiPort, '127.0.0.1', () => {
    const headers = Object.entries(req.headers)
      .map(([key, value]) => `${key}: ${value}`)
      .join('\r\n');
    upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`);
    upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

server.listen(webPort, () =>
  console.log(`Browser test server on http://localhost:${webPort}`),
);

const stop = async () => {
  server.close();
  await mongo.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
