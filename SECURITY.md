# Security

## Reporting a vulnerability

Please report security problems privately, by email to
**inixio.amillano@inixio.dev**, not in public issues or pull requests.

Include what is affected, how to reproduce it and what an attacker could do.
You will get an answer within a week. Once a fix is released, the report can
be made public and, if you want, you will be credited in the changelog.

Please do not test against the official instance at https://pautado.app with
other people's data, run denial-of-service tests or try social engineering.
Run your own copy instead: the README explains how.

## Supported versions

Security fixes go into the latest release. While Pautado is at version 0.x,
older releases are not updated: upgrade to the latest one.

## Running your own server

- Keep `JWT_SECRET`, the MongoDB passwords and `METRICS_TOKEN` secret, and
  generate them as `deploy/.env.example` explains.
- Serve Pautado only over HTTPS (the Docker setup does), so the session cookie
  is marked Secure.
- Never expose MongoDB or `/metrics` to the internet.
- Keep the images up to date and copy the backups off the server.
