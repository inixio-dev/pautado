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
npm test
npm run build
```

New behaviour needs tests. Changes to parsing or writing subtitle files need
tests with the kind of file that motivated them.

## Code layout

- `libs/subtitles` must not import anything from `apps/` or from NestJS: it is
  a standalone, MIT-licensed library.
- `apps/web/src/ui` holds the spartan/ui components. Add new ones with
  `npx ng g @spartan-ng/cli:ui --name <component>` from `apps/web`, and keep
  them under the MIT License. Pautado's own screens and logic go in
  `apps/web/src/app`.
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
