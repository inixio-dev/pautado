# Contributing to Pautado

Thanks for helping. Issues and pull requests are welcome.

## Before you start

- For anything bigger than a small fix, open an issue first so we can agree on
  the approach before you spend time on it.
- Keep pull requests focused on one change.

## Branches and pull requests

`main` always holds code that could be released. Nobody pushes to it
directly: every change, including the maintainer's, arrives through a pull
request.

1. Start from an up-to-date `main` and create a branch named after the kind
   of change:

   | Prefix | For |
   |---|---|
   | `feature/` | new behaviour, such as `feature/cue-history` |
   | `fix/` | bug fixes, such as `fix/srt-bom` |
   | `docs/` | documentation only |
   | `chore/` | tooling, CI and dependencies |

   Dependabot opens its own branches under `dependabot/`. If you don't have
   write access, fork the repository and branch in your fork.

2. Make small commits, each one a step that builds and passes the tests.
   Write the subject in the imperative, in sentence case and without a final
   full stop ("Add the cue history panel", "Fix the BOM in exported SRT
   files"), and use the body to say why, when the subject doesn't.

3. Keep the branch up to date by rebasing, not by merging `main` into it,
   because `main` keeps a linear history:

   ```bash
   git fetch origin
   git rebase origin/main
   git push --force-with-lease
   ```

4. Open the pull request against `main`. Say what changes and why, link the
   issue it closes (`Closes #12`) and mention anything reviewers should try
   by hand. CI runs every check listed under [Development](#development).

5. Once CI passes and the review is done, the pull request is merged with
   **Squash and merge** (one commit on `main`, for most changes) or
   **Rebase and merge** (when each commit is worth keeping). The branch is
   deleted automatically.

Releases are cut from `main` as described in [Releasing](#releasing).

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

## Code style

Formatting and linting are automatic; CI fails when either finds a problem.

- **Formatting** is [Prettier](https://prettier.io/): single quotes and
  trailing commas everywhere, and lines of up to 100 characters in the web
  app (`.prettierrc` and `apps/web/.prettierrc`). Run `npm run format`, at
  the root and in `apps/web`, to rewrite the files, and
  `npm run format:check` to only check them.
- **Linting** is [oxlint](https://oxc.rs/docs/guide/usage/linter), with the
  rules in `.oxlintrc.json` and `apps/web/.oxlintrc.json`. Run
  `npm run lint` in the same two places. The API and `libs/` are linted with
  type information, so promises must be awaited or handled. The web app
  fails on warnings too.
- **Types**: TypeScript in strict mode. Run `npm run typecheck` at the root;
  the web app is type-checked by `npm run build`.
- **Naming**: files in `kebab-case.ts`, tests next to the code as
  `*.spec.ts`, and end-to-end API tests in `apps/api/test/*.e2e-spec.ts`.
- **Comments** explain why, not what: name things so the code says what it
  does, and keep a comment for the reason behind a choice that is not
  obvious.

Set your editor to format with Prettier on save to avoid surprises in CI.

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
3. Open a pull request with these changes, from a branch such as
   `chore/release-x.y.z`, and merge it.
4. Tag the merged commit on `main` and push the tag:
   `git switch main && git pull && git tag -a vx.y.z -m "Pautado x.y.z" && git push origin vx.y.z`.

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
