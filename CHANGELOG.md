# Changelog

All notable changes to Pautado are listed here. Versions follow
[Semantic Versioning](https://semver.org/): while the major version is 0, a
minor version may include breaking changes, and they are listed under
**Upgrading**.

## [Unreleased]

## [0.3.0] - 2026-12-17

### Added

- A timeline in the editor shows each subtitle as a block against time, with
  zoom from the whole file down to 5 seconds. Overlapping subtitles sit in
  lanes of their own, blocks mark quality problems and the subtitles someone
  else is editing, and picking a block, with the mouse or the arrow keys,
  selects its row in the list.
- Change timings on the timeline: drag a subtitle's edges or the whole block,
  and it stops on its neighbours' edges, the minimum gap after them and the
  video's playhead. From the keyboard, Tab reaches the edges of the selected
  subtitle and the arrow keys move them by 40 ms, or 1 s with Shift; Alt and
  the arrows move the whole subtitle. The change is locked, checked and saved
  like typed times, and others see it at once.
- Watch the video while you translate: the editor plays it from your own
  device, without uploading it, shows the subtitle on screen over it and marks
  its row, moves the timeline's playhead with playback, and jumps to a
  subtitle when you open it.
- Each collaborator has their own colour in the editor, the same in every
  project unless it clashes with another member's, and never shared with
  anyone else in a project of up to eight people. The "is editing" badge, a
  bar on the row they hold and their block on the timeline use it, and the
  header shows a circle with the initials of everyone else who has the
  translation open, updated as people come and go. The real-time connection
  sends a new `presence` event with who is there.

### Upgrading

- The Content Security Policy needs `media-src 'self' blob:` for the editor to
  play videos. If you run your own copy of `deploy/Caddyfile` or another
  reverse proxy, add it to the `Content-Security-Policy` header.

## [0.2.0] - 2026-12-16

### Added

- `deploy/docker-compose.otel.yml`: an OpenTelemetry Collector that sends the
  api's traces and metrics, including the `pautado_*` metrics, to Grafana
  Cloud or any OTLP endpoint.
- Search engines and link previews: a title, description and share image in
  English and Spanish (`?lang=es`), `robots.txt` and `sitemap.xml`. The
  address can choose the interface language with `?lang=en` or `?lang=es`.
- Change when a subtitle starts and ends while editing it, with the duration and
  reading speed updated as you type.
- Search the editor's subtitles, in the original and the translation, ignoring
  case and accents.
- Download a copy of your personal data from your account page, a JSON file of
  everything the instance keeps about you (`GET /auth/me/export`), for the GDPR
  rights of access and portability.

### Fixed

- Quality alerts in the editor that need more than one line are no longer cut
  off on wide screens.
- A cue saved, added or deleted just as its translation was approved no longer
  changes the approved translation.
- The editor no longer shows a translation that finished loading after you had
  opened another one, nor loses changes other people make while it loads.
- Closing the tab releases the subtitle you were editing at once, instead of
  leaving it locked until the lock expires.

## [0.1.0] - 2026-12-15

The first release: a rewrite of whobtitulos and subtitoolando-api.

### Added

- Projects with members and roles (translator, reviewer, owner), media and
  translations from one language to another.
- A subtitle editor with locks, version checks, real-time updates, quality
  checks, import from SRT and WebVTT, and export.
- A review workflow: in progress, in review, approved.
- Invitation links with a role, an expiry and a number of uses, which work
  while registration is closed.
- The web app in English and Spanish.
- Accounts: change name and password, recover a forgotten password by email,
  sign out everywhere, and delete the account.
- An administration command for the people who run a server: list, disable,
  enable and delete accounts, print password reset links, delete projects,
  review content reports, see database migrations and send a test email.
- A home page for visitors that explains Pautado and has a small editor to
  try it, with the quality checks and the review workflow.
- A legal notice, privacy and terms page filled in from the server's settings,
  a form to report illegal content, and a link to the source code of the
  running version.
- JSON logs with request ids, Prometheus metrics and OpenTelemetry tracing.
- Docker images and a Docker Compose setup with HTTPS, a MongoDB replica set
  with authentication and daily backups.

[Unreleased]: https://github.com/inixio-dev/pautado/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/inixio-dev/pautado/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/inixio-dev/pautado/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/inixio-dev/pautado/releases/tag/v0.1.0
