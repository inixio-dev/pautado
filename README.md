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

A NestJS monorepo:

| Path | What it is |
|---|---|
| `apps/api` | The HTTP and WebSocket API (NestJS, MongoDB through Mongoose) |
| `libs/subtitles` | `@pautado/subtitles`: SRT and WebVTT parsing and writing, encoding detection, timecodes and quality checks. Plain TypeScript with no framework dependency |

## Getting started

Requirements: Node.js 22.12 or later and MongoDB (Docker works).

```bash
npm install
docker compose up -d          # MongoDB on 127.0.0.1:27017
cp .env.example .env          # then set JWT_SECRET
npm run start:dev
```

The first account to register can always do so; set `ALLOW_REGISTRATION=true`
to let anyone else register.

## Tests

```bash
npm test            # unit tests
npm run test:e2e    # the whole API against an in-memory MongoDB
npm run lint
```

The first end-to-end run downloads a MongoDB binary for `mongodb-memory-server`.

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
- **Real time**: clients connect with Socket.IO (`auth: { token }`), send
  `subscribe` with `{ translationId }`, and receive `cue.*`, `cues.replaced` and
  `translation.status` events. All writes go through the REST API.
- **Quality checks** (`GET /translations/:id/qc`): characters per second and per
  line, number of lines, minimum and maximum duration, gaps and overlaps, with
  defaults that each project can override.

## API

All routes except `POST /auth/register`, `POST /auth/login` and `GET /health`
need `Authorization: Bearer <token>`.

| Route | |
|---|---|
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | Accounts |
| `GET, POST /projects` · `GET, PATCH, DELETE /projects/:id` | Projects |
| `POST /projects/:id/members` · `PATCH, DELETE /projects/:id/members/:userId` | Members |
| `GET, POST /projects/:id/media` · `GET, PATCH, DELETE /media/:id` | Media |
| `GET, POST /media/:id/translations` · `GET, DELETE /translations/:id` | Translations |
| `POST /translations/:id/status` | Change status |
| `POST /translations/:id/import` | Replace the cues with an SRT or WebVTT file (`file` field) |
| `GET /translations/:id/export?format=srt\|vtt&content=text\|source` | Download |
| `GET /translations/:id/qc` | Quality check |
| `GET, POST /translations/:id/cues` · `PATCH, DELETE /cues/:id` | Cues |
| `POST, DELETE /cues/:id/lock` | Take, renew or release a lock |

## License and trademark · Licencia y marca

### English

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
  Only <OFFICIAL_INSTANCE_URL> is the official instance. Public forks and
  deployments must use their own name and branding and say they are not the
  official instance; "Based on Pautado" is fine. See
  [TRADEMARKS.md](TRADEMARKS.md).
- **Contributing**: no CLA. Contributions are licensed under the licence of
  the files they change; see [CONTRIBUTING.md](CONTRIBUTING.md).

### Español

- **Código**: Pautado es software libre bajo la
  [GNU Affero General Public License v3.0 only](LICENSE), con los términos
  adicionales de [NOTICE](NOTICE). Cualquiera puede usarlo, estudiarlo,
  modificarlo y desplegarlo, con o sin ánimo de lucro. Si ofreces una versión
  modificada como servicio en red, debes ofrecer a sus usuarios el código
  fuente de tu versión.
- **Librería**: `@pautado/subtitles` (`libs/subtitles`) se distribuye bajo la
  [licencia MIT](libs/subtitles/LICENSE) y se puede usar en cualquier proyecto.
- **Atribución**: las copias y los forks deben conservar la atribución de
  [NOTICE](NOTICE) y mostrarla entre los avisos legales de su interfaz (por
  ejemplo, en una página "Acerca de").
- **Marca**: el nombre y los logotipos de Pautado no están cubiertos por estas
  licencias. La única instancia oficial es <OFFICIAL_INSTANCE_URL>. Los forks y
  despliegues públicos deben usar su propio nombre e imagen y aclarar que no
  son la instancia oficial; «Basado en Pautado» está permitido. Consulta
  [TRADEMARKS.md](TRADEMARKS.md).
- **Contribuciones**: sin CLA. Cada contribución se licencia bajo la licencia
  de los ficheros que modifica; consulta [CONTRIBUTING.md](CONTRIBUTING.md).

### Footer text · Texto para el pie de página

Official instance · Instancia oficial:

```text
Pautado™ · © 2026 Inixio Amillano Casteig and contributors · Free software (AGPL-3.0) · Source code
Pautado™ · © 2026 Inixio Amillano Casteig y colaboradores · Software libre (AGPL-3.0) · Código fuente
```

Forks and third-party deployments (recommended in the footer; the attribution
itself is required among the legal notices) · Forks y despliegues de terceros
(recomendado en el pie; la atribución en sí es obligatoria en los avisos
legales):

```text
Based on Pautado (https://github.com/inixio-dev/pautado) · © Inixio Amillano Casteig and contributors · AGPL-3.0 · Source code of this version · Not the official Pautado instance
Basado en Pautado (https://github.com/inixio-dev/pautado) · © Inixio Amillano Casteig y colaboradores · AGPL-3.0 · Código fuente de esta versión · No es la instancia oficial de Pautado
```

"Source code" must link to the code of the version actually running.
«Código fuente» debe enlazar al código de la versión que se está ejecutando.
