# Pautado

Collaborative subtitle translation for audiovisual translators.

A team imports a subtitle file, translates it cue by cue at the same time without
overwriting each other, sends it to review, checks it against the project's
subtitling rules and exports the result.

> *Pautar* is what Spanish-speaking subtitlers call spotting: setting when each
> subtitle appears and disappears.

## History

Pautado began in 2022 as **Whobtitulos**, a fan-made tool built so that a group
of whovians could translate *Doctor Who* subtitles into Spanish as easily,
quickly and comfortably as possible. With no platform offering *Doctor Who* in
Spain at the time, it was made by the community, for the community.

Pautado is the next step: the same idea, rebuilt from scratch as an open source
translation tool for any audiovisual translator and any production.

*Doctor Who is a trademark of the BBC. Pautado is not affiliated with or
endorsed by the BBC.*

## Repository

A monorepo with the API, the web app and a shared library:

| Path | What it is |
|---|---|
| `apps/api` | The HTTP and WebSocket API (NestJS, MongoDB through Mongoose) |
| `apps/web` | The web app (Angular, Tailwind CSS, Angular CDK and spartan/ui components). A separate npm project with its own `package.json` |
| `libs/subtitles` | `@pautado/subtitles`: SRT and WebVTT parsing and writing, encoding detection, timecodes and quality checks. Plain TypeScript with no framework dependency |

## Getting started

Requirements: Node.js 22.12 or later and MongoDB 7 or later running as a
replica set. A single node is enough; Pautado needs it for transactions and
refuses to start without it. The Docker setup below already runs one.

```bash
npm install
docker compose up -d          # MongoDB on 127.0.0.1:27017
cp .env.example .env          # then set JWT_SECRET
npm run start:dev
```

With your own MongoDB, start `mongod` with `--replSet rs0`, run
`rs.initiate()` once in `mongosh`, and add `?replicaSet=rs0` to
`MONGODB_URI`.

The first account to register can always do so. After that, people join
through invitation links that project owners create in the Members tab, even
while registration is closed; set `ALLOW_REGISTRATION=true` to let anyone
register without one.

With the API running, start the web app in another terminal:

```bash
cd apps/web
npm install
npm start                     # http://localhost:4200
```

The development server forwards `/api` to the API on port 3000.

## Tests

```bash
npm test            # unit tests
npm run test:e2e    # the whole API against an in-memory MongoDB
npm run lint

cd apps/web
npm test            # web app unit tests
npm run lint
npm run i18n:check  # every message has a Spanish translation
```

The first end-to-end run downloads a MongoDB binary for `mongodb-memory-server`.

`npm run test:cov` and `npm run test:e2e:cov` also measure coverage and write
an HTML report to `coverage/unit` and `coverage/e2e`; in `apps/web`,
`npm run test:cov` writes it to `apps/web/coverage/web`. CI does the same: the
summary is on each run's page and the reports are attached as artifacts. Most
of the API is covered by the end-to-end tests; the unit tests mostly cover
`libs/subtitles`.

## How it works

- **Projects** have members with a role: `translator`, `reviewer` or `owner`.
  Projects hold **media** (an episode, a film), and each media has
  **translations** from one language to another, made of **cues**.
- **Status**: a translation is `in_progress`, `in_review` or `approved`.
  Anyone can send it to review; reviewers send it back or approve it; only
  owners reopen approved work. In progress, every member edits; in review,
  reviewers and owners; once approved, nobody.
- **Editing a cue**: lock it (`POST /cues/:id/lock`), save naming the version
  you started from (`PATCH /cues/:id`), release it. Locks expire unless renewed,
  so a closed tab does not block a cue. A save based on an old version is
  refused with the current cue, so nobody overwrites work they have not seen.
- **Real time**: clients connect with Socket.IO (the session cookie, or
  `auth: { token }`), send
  `subscribe` with `{ translationId }`, and receive `cue.*`, `cues.replaced` and
  `translation.status` events. All writes go through the REST API.
- **Consistency**: importing a file, deleting a project, media or translation,
  creating anything inside one and signing up with an invitation each run in a
  single MongoDB transaction, so a failure leaves nothing half done. Writes
  that race for the same document conflict and are retried, so an import
  cannot overwrite a cue someone has just locked, and nothing is created
  inside a parent that is being deleted. Membership changes check the
  project's version and retry, so concurrent changes are not lost and a
  project always keeps an owner.
- **Quality checks** (`GET /translations/:id/qc`): characters per second and per
  line, number of lines, minimum and maximum duration, gaps and overlaps, with
  defaults that each project can override.

## Operations

- **Logs**: one JSON object per line on stdout (`LOG_FORMAT=pretty` for
  development), with the request id, the user id, the status and the response
  time of every request. Authorization headers and cookies are redacted.
  Imports, deletions, invitations and transactions that had to be retried are
  logged as events.
- **Request ids**: every response carries `x-request-id`. A valid incoming
  `x-request-id` is kept, so a proxy's id can be followed through the logs.
- **Metrics**: set `METRICS_TOKEN` and scrape `GET /metrics` with
  `Authorization: Bearer <token>`. Besides process metrics, it reports HTTP
  request durations by route and status, transactions and their retries,
  imports, cue locks and saves and their conflicts, accepted invitations and
  open real-time connections, all prefixed `pautado_`.
- **Traces**: OpenTelemetry's zero-code instrumentation is installed. Start
  the API with
  `NODE_OPTIONS="--import @opentelemetry/auto-instrumentations-node/register"`
  and the usual `OTEL_*` variables, for example
  `OTEL_SERVICE_NAME=pautado-api` and
  `OTEL_EXPORTER_OTLP_ENDPOINT=http://collector:4318`. Logs then include
  `trace_id` and `span_id`.

## Deploying

`deploy/` runs everything on one server with Docker Compose: MongoDB as a
password-protected replica set, the API, Caddy serving the web app with
automatic HTTPS, and daily backups.

```bash
cd deploy
cp .env.example .env      # set DOMAIN, ACME_EMAIL, the secrets and INSTANCE_*
docker compose up -d --build
```

Point the domain's A/AAAA records (and `www`) at the server and open ports 80
and 443; Caddy gets the certificate on first start. `/metrics` is never served
publicly: scrape the `api` container from inside the Docker network.

- **Backups** are compressed `mongodump` archives in `deploy/backups` (or
  `BACKUP_DIR`), one a day, kept for `BACKUP_KEEP_DAYS`. Copy them off the
  server. To restore one:

  ```bash
  docker compose exec -T mongo sh -c 'mongorestore --drop --archive --gzip \
    -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" \
    --authenticationDatabase admin' < backups/pautado-<date>.archive.gz
  ```

- **MongoDB on recent kernels**: MongoDB 8 refuses to start on Linux 6.19 to
  7.0.13 ([SERVER-121912](https://jira.mongodb.org/browse/SERVER-121912)),
  which includes current Docker Desktop. Both compose files set
  `GLIBC_TUNABLES=glibc.pthread.rseq=1`, which lets it start at some cost in
  allocator speed; remove it once the host runs 7.0.14 or later.

## API

All routes except `POST /auth/register`, `POST /auth/login`,
`POST /auth/logout`, `GET /invitations/:token`, `GET /instance`, `GET /health`
and `GET /metrics` need a session.

- **In the browser**, signing in sets the `pautado_session` cookie (HttpOnly,
  `SameSite=Lax`, Secure over https). Requests that change something must also
  send `x-csrf-protection: 1`, which other sites cannot add, and real-time
  connections are accepted only from the site itself or `CORS_ORIGINS`.
- **Scripts and other clients** send the `accessToken` from the sign-in
  response as `Authorization: Bearer <token>` and need no extra header.

| Route | |
|---|---|
| `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Accounts |
| `GET /instance` | Who runs this server, for the legal page |
| `GET, POST /projects` · `GET, PATCH, DELETE /projects/:id` | Projects |
| `POST /projects/:id/members` · `PATCH, DELETE /projects/:id/members/:userId` | Members |
| `GET, POST /projects/:id/invitations` · `DELETE /projects/:id/invitations/:invitationId` | Invitation links |
| `GET /invitations/:token` · `POST /invitations/:token/accept` | See and accept an invitation |
| `GET, POST /projects/:id/media` · `GET, PATCH, DELETE /media/:id` | Media |
| `GET, POST /media/:id/translations` · `GET, DELETE /translations/:id` | Translations |
| `POST /translations/:id/status` | Change status |
| `POST /translations/:id/import` | Replace the cues with an SRT or WebVTT file (`file` field) |
| `GET /translations/:id/export?format=srt\|vtt&content=text\|source` | Download |
| `GET /translations/:id/qc` | Quality check |
| `GET, POST /translations/:id/cues` · `PATCH, DELETE /cues/:id` | Cues |
| `POST, DELETE /cues/:id/lock` | Take, renew or release a lock |

## License and trademark

- **Code**: Pautado is free software under the
  [GNU Affero General Public License v3.0 only](LICENSE), with the additional
  terms in [NOTICE](NOTICE). Anyone may use, study, change and deploy it,
  commercially or not. If you run a modified version as a network service, you
  must offer its users the source code of your version.
- **Library**: `@pautado/subtitles` (`libs/subtitles`) is under the
  [MIT License](libs/subtitles/LICENSE), so it can be used in any project.
- **Attribution**: copies and forks must keep the attribution in
  [NOTICE](NOTICE), and their interface must show it among its legal notices
  (for example on an "About" page).
- **Trademark**: the Pautado name and logos are not covered by these licences.
  Only [pautado.app](https://pautado.app) is the official instance. Public forks and
  deployments must use their own name and branding and say they are not the
  official instance; "Based on Pautado" is fine. See
  [TRADEMARKS.md](TRADEMARKS.md).
- **Contributing**: no CLA. Contributions are licensed under the licence of
  the files they change; see [CONTRIBUTING.md](CONTRIBUTING.md).

### Footer text

Official instance:

```text
Pautado™ · © 2026 Inixio Amillano Casteig and contributors · Free software (AGPL-3.0) · Source code
```

Forks and third-party deployments (recommended in the footer; the attribution
itself is required among the legal notices):

```text
Based on Pautado (https://github.com/inixio-dev/pautado) · © Inixio Amillano Casteig and contributors · AGPL-3.0 · Source code of this version · Not the official Pautado instance
```

"Source code" must link to the code of the version actually running.
