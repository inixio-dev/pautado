# Pautado
<div align="center">
  <p align="center">
  <img src="apps/web/src/assets/pautado-logo.png" alt="Logo Pautado" width="380" />
</p>

  <br /><br />

[![Angular](https://img.shields.io/badge/Angular-22-EF4444?style=for-the-badge&logo=angular&logoColor=EF4444&labelColor=111111)](https://angular.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-24-green?style=for-the-badge&logo=nodedotjs&logoColor=green&labelColor=111111)](https://nodejs.org/)
[![NestJS](https://img.shields.io/badge/NestJS-12-EF4444?style=for-the-badge&logo=nestjs&logoColor=red&labelColor=111111)](https://nestjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7%2B-green?style=for-the-badge&logo=mongodb&logoColor=green&labelColor=111111)](https://www.mongodb.com/)

[![License: AGPL v3](https://img.shields.io/badge/Open_Source-AGPL--3.0-EF4444?style=for-the-badge&logo=opensourceinitiative&logoColor=white&labelColor=111111)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/inixio-dev/pautado/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&labelColor=111111&label=CI)](https://github.com/inixio-dev/pautado/actions)
[![Coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Finixio-dev%2Fpautado%2Fbadges%2Fcoverage.json&style=for-the-badge&logo=codecov&logoColor=white&labelColor=111111)](https://app.codecov.io/gh/inixio-dev/pautado)
[![OpenSSF Scorecard](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Finixio-dev%2Fpautado%2Fbadges%2Fscorecard.json&style=for-the-badge&logo=openssf&logoColor=white&labelColor=111111)](https://scorecard.dev/viewer/?uri=github.com/inixio-dev/pautado)
[![OpenSSF Best Practices](https://img.shields.io/cii/level/18406?style=for-the-badge&logo=openssf&logoColor=white&labelColor=111111&label=OpenSSF%20Best%20Practices)](https://www.bestpractices.dev/projects/18406)
[![Vibe score](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Finixio-dev%2Fpautado%2Fbadges%2Fvibe.json&style=for-the-badge&labelColor=111111)](https://isvibecoded.com/inixio-dev/pautado)
[![RepoGrade](https://www.repo-grade.com/api/badge/inixio-dev/pautado)](https://www.repo-grade.com/report/inixio-dev/pautado)

</div>


Collaborative subtitle translation for audiovisual translators.

A team imports a subtitle file, translates it cue by cue at the same time without
overwriting each other, sends it to review, checks it against the project's
subtitling rules and exports the result.

> *Pautar* is what Spanish-speaking subtitlers call spotting: setting when each
> subtitle appears and disappears.

## History

Pautado began in 2021 as **Whobtitulos**, a fan-made tool built so that a group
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
| `e2e` | Browser and accessibility tests (Playwright and axe) |
| `deploy` | Docker images and the Docker Compose setup for a server |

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

Settings in `.env.local` take precedence over `.env`; git ignores both. Tests
read neither, so local settings such as a real SMTP server never reach them.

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

The browser tests drive the built app in Chrome, two users at once, and check
every main screen with axe for WCAG 2.1 AA problems, in the light and the dark
theme:

```bash
npm run build && (cd apps/web && npm run build)
npx playwright install chromium   # once; locally your own Chrome also works
npm run test:browser
```

The first end-to-end run downloads a MongoDB binary for `mongodb-memory-server`.

`npm run test:cov` and `npm run test:e2e:cov` also measure coverage and write
an HTML report to `coverage/unit` and `coverage/e2e`; in `apps/web`,
`npm run test:cov` writes it to `apps/web/coverage/web`. CI does the same: the
summary is on each run's page and the reports are attached as artifacts. Most
of the API is covered by the end-to-end tests; the unit tests mostly cover
`libs/subtitles`.

## How it works

Projects have members with a role: `translator`, `reviewer` or `owner`. A
project holds media (an episode, a film), and each media has translations from
one language to another, made of cues.

A translation is `in_progress`, `in_review` or `approved`. Anyone can send it
to review; reviewers send it back or approve it; only owners reopen approved
work. In progress, every member edits; in review, reviewers and owners; once
approved, nobody.

### Editing

To edit a cue, lock it (`POST /cues/:id/lock`), save naming the version
you started from (`PATCH /cues/:id`), release it. Locks expire unless renewed,
so a closed tab does not block a cue. A save based on an old version is
refused with the current cue, so nobody overwrites work they have not seen.

Clients follow changes in real time over Socket.IO (with the session cookie,
or `auth: { token }`): they send `subscribe` with `{ translationId }` and
receive `cue.*`, `cues.replaced` and `translation.status` events, and
`presence` with `{ translationId, users }`: everyone who has the translation
open, once per person, sent again whenever someone joins or leaves. All writes
go through the REST API.

The editor gives each collaborator a colour from a fixed palette of eight. Each
person has a preferred colour, picked from their user id, so they look the same
in every project and on every device. When two members of a project prefer the
same colour, the older account keeps it and the other takes one that no member
has, in that project only; every client works this out from the member list.
Colours repeat only in projects with more than eight members. Every colour
meets WCAG contrast in the light and dark themes, and none is the only sign:
badges keep the name, and the circles in the header keep the initials.

### Watching the video

The editor plays the video from each person's own device, next to the
subtitles: the browser reads the file and nothing uploads it, so Pautado never
stores or serves video and work under NDA stays where it is. Each member
opens their own copy. The subtitle on screen shows over the video and is
marked in the list, the timeline's playhead follows playback, and opening a
subtitle moves the video to its start.

Browsers play MP4 (H.264) and WebM everywhere. MKV, ProRes, HEVC and other
formats depend on the browser and the system, so convert the file if the
editor says it cannot play it. The page needs `media-src 'self' blob:` in its
Content Security Policy, as in `deploy/Caddyfile`.

### Accounts

People change their name and password, recover a forgotten
password by email, sign out everywhere and delete their account from the
account page. Changing or recovering the password, signing out everywhere,
being disabled or deleting the account ends every session at once,
real-time connections included. Deleting an account removes the projects
where it was the only member, and keeps its subtitles in shared projects
under the name "Deleted account"; it is refused while it is the only owner
of a project others work on.

### Consistency

Importing a file, deleting a project, media or translation,
creating anything inside one and signing up with an invitation each run in a
single MongoDB transaction, so a failure leaves nothing half done. Writes
that race for the same document conflict and are retried, so an import
cannot overwrite a cue someone has just locked, and nothing is created
inside a parent that is being deleted. Membership changes check the
project's version and retry, so concurrent changes are not lost and a
project always keeps an owner.

### Quality checks

`GET /translations/:id/qc` checks characters per second and per line, number
of lines, minimum and maximum duration, gaps and overlaps, with defaults that
each project can override.

## Operations

The API logs one JSON object per line on stdout (`LOG_FORMAT=pretty` for
development), with the request id, the user id, the status and the response
time of every request. Authorization headers and cookies are redacted.
Imports, deletions, invitations and transactions that had to be retried are
logged as events.

Every response carries `x-request-id`. A valid incoming
`x-request-id` is kept, so a proxy's id can be followed through the logs.

For metrics, set `METRICS_TOKEN` and scrape `GET /metrics` with
`Authorization: Bearer <token>`. Besides process metrics, it reports HTTP
request durations by route and status, transactions and their retries,
imports, cue locks and saves and their conflicts, accepted invitations and
open real-time connections, all prefixed `pautado_`.

For traces, OpenTelemetry's zero-code instrumentation is installed. Start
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
cp .env.example .env      # set DOMAIN, ACME_EMAIL, the secrets, email and INSTANCE_*
docker compose pull       # the published images; or build them with --build
docker compose up -d
```

To upgrade, set `PAUTADO_VERSION` to the new release, read its **Upgrading**
notes in [CHANGELOG.md](CHANGELOG.md), then `docker compose pull` and
`docker compose up -d`. The API applies pending database migrations when it
starts, one at a time and each in a transaction, and refuses to start on a
database that a newer version has already migrated: to go back, restore the
backup taken before upgrading.

### Administration

There is no admin screen; the people who run a server use a command in the
API container:

```bash
docker compose exec api node dist/apps/api/main.js admin
docker compose exec api node dist/apps/api/main.js admin users disable someone@example.com
docker compose exec api node dist/apps/api/main.js admin reports list
```

It lists, disables, enables and deletes accounts, prints password reset
links (the way to help someone when the server sends no email), shows and
deletes projects, closes content reports, shows the migrations and sends a
test email.

### Email and content reports

Email (`MAIL_TRANSPORT=smtp`, `SMTP_URL`, `MAIL_FROM`) sends password
recovery links, and sends each content report to `INSTANCE_CONTACT_EMAIL`.
Any SMTP provider works. After setting it up, check it with
`docker compose exec api node dist/apps/api/main.js admin mail test <address>`,
which signs in to the SMTP server and sends a test email, or says why it
could not.

Content reports come from the public form at `/report` and are kept in
the database even if the email fails.

### Domain and backups

Point the domain's A/AAAA records (and `www`) at the server and open ports 80
and 443; Caddy gets the certificate on first start. `/metrics` is never served
publicly: scrape the `api` container from inside the Docker network.

Lower the records' TTL (to 300 seconds, say) before pointing them at a new
server: until the old value expires, Let's Encrypt may still see the previous
address. Until Caddy has a certificate, browsers show `ERR_SSL_PROTOCOL_ERROR`
and `curl` reports `tlsv1 alert internal error`; plain `http://` is no
fallback on `.app` domains, which browsers always open over HTTPS. If
`docker compose logs web` shows a challenge checked against an address that
is not the server's, wait for the DNS caches to expire rather than
restarting Caddy: it retries by itself, also with ZeroSSL, and every restart
spends a failed attempt from Let's Encrypt's hourly limit.

Backups are compressed `mongodump` archives in `deploy/backups` (or
`BACKUP_DIR`), one a day, kept for `BACKUP_KEEP_DAYS`. Copy them off the
server. To restore one:

```bash
docker compose exec -T mongo sh -c 'mongorestore --drop --archive --gzip \
  -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin' < backups/pautado-<date>.archive.gz
```

### Monitoring

`deploy/docker-compose.otel.yml` turns on the api's OpenTelemetry
instrumentation and adds a small OpenTelemetry Collector (about 60 MB of
memory). The collector also scrapes `/metrics`, so the `pautado_*` metrics
travel with the traces, and sends everything to an OTLP endpoint with basic
authentication, such as [Grafana Cloud](https://grafana.com/products/cloud/),
which has a free tier. Pick an EU region when you create the stack if the
data has to stay in the EU, and mention the provider on the privacy page.

In Grafana Cloud, the stack's OpenTelemetry tile gives the endpoint and the
instance ID, and creates a token. Put them in `deploy/.env` as
`OTLP_ENDPOINT`, `OTLP_USER` and `OTLP_PASSWORD`, set `METRICS_TOKEN`, and
start it, keeping both `-f` in every later `docker compose` command:

```bash
docker compose -f docker-compose.yml -f docker-compose.otel.yml up -d
```

Traces then appear under Explore, Tempo, service `pautado-api`, and the
metrics in the Prometheus data source.

### Search engines and link previews

Caddy writes this server's address into the page head, `robots.txt` and
`sitemap.xml` as it serves them (its `templates` directive), so search engines
and link previews get absolute addresses on any domain. Only the landing page
and `/legal` are listed for indexing, each in English and, with `?lang=es`, in
Spanish; the app itself is disallowed in `robots.txt`. The share image is
`apps/web/src/assets/og-image.jpg`.

### MongoDB on recent kernels

MongoDB 8 refuses to start on Linux 6.19 to
7.0.13 ([SERVER-121912](https://jira.mongodb.org/browse/SERVER-121912)),
which includes current Docker Desktop. Both compose files set
`GLIBC_TUNABLES=glibc.pthread.rseq=1`, which lets it start at some cost in
allocator speed; remove it once the host runs 7.0.14 or later.

## API

All routes except `POST /auth/register`, `POST /auth/login`,
`POST /auth/logout`, `POST /auth/password-reset` (and `/confirm`),
`POST /reports`, `GET /invitations/:token`, `GET /instance`, `GET /health` and
`GET /metrics` need a session.

In the browser, signing in sets the `pautado_session` cookie (HttpOnly,
`SameSite=Lax`, Secure over https). Requests that change something must also
send `x-csrf-protection: 1`, which other sites cannot add, and real-time
connections are accepted only from the site itself or `CORS_ORIGINS`.

Scripts and other clients send the `accessToken` from the sign-in
response as `Authorization: Bearer <token>` and need no extra header.

| Route | |
|---|---|
| `POST /auth/register`, `POST /auth/login`, `POST /auth/logout` | Sessions |
| `GET, PATCH, DELETE /auth/me` · `GET /auth/me/export` · `POST /auth/password` · `POST /auth/sessions/revoke` | Your account, and a copy of your personal data |
| `POST /auth/password-reset` · `POST /auth/password-reset/confirm` | Password recovery |
| `POST /reports` | Report content |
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

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md)
explains how to set up the project, the checks a change must pass, how
branches and pull requests work, and how contributions are licensed. In
short: branch from `main` as `feature/…`, `fix/…`, `docs/…` or `chore/…`,
keep the branch rebased on `main`, and open a pull request; nothing is pushed
to `main` directly.

## License and trademark

Pautado is free software under the
[GNU Affero General Public License v3.0 only](LICENSE), with the additional
terms in [NOTICE](NOTICE). Anyone may use, study, change and deploy it,
commercially or not. If you run a modified version as a network service, you
must offer its users the source code of your version.

The `@pautado/subtitles` library (`libs/subtitles`) is under the
[MIT License](libs/subtitles/LICENSE), so it can be used in any project.

Copies and forks must keep the attribution in
[NOTICE](NOTICE), and their interface must show it among its legal notices
(for example on an "About" page).

The Pautado name and logos are not covered by these licences.
Only [pautado.app](https://pautado.app) is the official instance. Public forks and
deployments must use their own name and branding and say they are not the
official instance; "Based on Pautado" is fine. See
[TRADEMARKS.md](TRADEMARKS.md).

There is no CLA: contributions are licensed under the licence of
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
