# Contributing to Pautado

Thanks for helping. Issues and pull requests are welcome.

## Before you start

- For anything bigger than a small fix, open an issue first so we can agree on
  the approach before you spend time on it.
- Keep pull requests focused on one change.

## Development

```bash
npm install
docker compose up -d
cp .env.example .env   # set JWT_SECRET
npm run start:dev
```

Before opening a pull request, make sure these pass (CI runs them too):

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:e2e
```

For changes to the web app, in `apps/web`:

```bash
npm run format:check
npm run lint
npm run i18n:check
npm test
npm run build
```

Changes to what people see or do in the browser should also pass
`npm run test:browser` (see the README), which includes the accessibility
checks.

New behaviour needs tests. Changes to parsing or writing subtitle files need
tests with the kind of file that motivated them. Add a line about any change
people will notice to the top section of [CHANGELOG.md](CHANGELOG.md).

Report security problems privately, as [SECURITY.md](SECURITY.md) explains.

## Changing the database

Mongoose schemas describe new documents; existing data does not change by
itself. When a change needs existing documents updated (a new required field,
a renamed field, a new unique index on data that may have duplicates), add a
migration to the end of `MIGRATIONS` in `apps/api/src/database/migrations.ts`:

- Give it the next number and a short name, such as `0002-rename-notes`.
  Never edit or reorder a migration that is in a release.
- Do all its work with the `session` it receives, so it runs in the same
  transaction that records it.
- Make it safe to run on any data the previous release could have written,
  and test it in `apps/api/test/migrations.e2e-spec.ts`.
- Mention it under **Upgrading** in the changelog.

## Releasing

1. Update the version in `package.json` and `apps/web/package.json`
   (`npm version <x.y.z> --no-git-tag-version` in both folders).
2. In `CHANGELOG.md`, give the top section the version and today's date, as
   `## [x.y.z] - YYYY-MM-DD`, and add its link at the bottom.
3. Commit, then tag and push: `git tag vx.y.z && git push origin vx.y.z`.

The release workflow checks that the tag, both versions and the changelog
agree, publishes the `pautado-api` and `pautado-web` images to GitHub
Container Registry for amd64 and arm64, and creates the GitHub release with
the changelog section as its notes.

## Code layout

- `libs/subtitles` must not import anything from `apps/` or from NestJS: it is
  a standalone, MIT-licensed library.
- `apps/web/src/ui` holds the spartan/ui components, under the MIT License.
  To add one, from `apps/web` run `npm i -D --no-save @spartan-ng/cli` and
  `npx ng g @spartan-ng/cli:ui --name <component>`. The generator is not kept
  as a dependency because its own dependencies have unfixed advisories.
  Pautado's own screens and logic go in `apps/web/src/app`.
- The web app is in English and Spanish. Mark every text people will read
  for translation: the `i18n` attribute in templates and `$localize` in
  TypeScript, each with a readable ID such as `@@members.addTitle`. Then run
  `npm run i18n:extract` in `apps/web` and add the Spanish text to
  `src/locale/messages.es.json`; `npm run i18n:check` fails while a message
  has no translation. To add a language, add it to `UI_LANGUAGES` in
  `src/app/core/i18n.ts`, create `src/locale/messages.<code>.json` and load it
  in `src/main.ts`.
- In the API, every access decision goes through `ProjectAccessService` or
  `TranslationAccessService`. Do not check roles anywhere else.

## Licensing of contributions

There is no contributor licence agreement (CLA) to sign. Contributions follow
the **inbound = outbound** rule: by opening a pull request, you agree that

1. your contribution is licensed under the licence of the files it changes:
   the **GNU AGPL v3.0 only**, with the additional terms in [NOTICE](NOTICE),
   for everything outside `libs/subtitles` and `apps/web/src/ui`, and the
   **MIT License** for those two folders;
2. you wrote it, or otherwise have the right to submit it under that licence;
3. you keep the copyright of your contribution. Pautado's copyright notice
   names "the Pautado contributors", and the Git history records who wrote
   what.

New files must start with the matching header:

```ts
// SPDX-License-Identifier: AGPL-3.0-only   (apps/)
// SPDX-License-Identifier: MIT             (libs/subtitles/, apps/web/src/ui/)
```

Contributing does not give you any right to the Pautado name or logos; see
[TRADEMARKS.md](TRADEMARKS.md).
