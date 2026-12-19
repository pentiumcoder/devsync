# DevSync

An engineering collaboration and workflow platform built with the MERN stack. DevSync is being
built to bring pull requests, reviews and CI runs from a team's GitHub repositories into one place.

## Features

- Create an account, sign in and out, change your name or password
- Create organizations and switch between them
- Invite people with a link that works once and expires after 7 days
- Give each member a role, change it, or remove them
- See every membership, invitation and settings change in an audit log

Connecting GitHub, pull requests, CI runs and notifications are not built yet.

### Roles

| Action                                        | Admin | Team lead | Developer | Viewer |
| --------------------------------------------- | ----- | --------- | --------- | ------ |
| See the organization and its members          | Yes   | Yes       | Yes       | Yes    |
| Leave the organization                        | Yes   | Yes       | Yes       | Yes    |
| Invite people, change roles, remove members   | Yes   | No        | No        | No     |
| Rename the organization and see the audit log | Yes   | No        | No        | No     |

Team lead, Developer and Viewer have the same access for now. They will differ once repositories
and teams are added. An organization always keeps at least one admin.

## Technologies

- **Web:** React, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router
- **API:** Node.js, Express, TypeScript, Mongoose, Zod, Pino
- **Data:** MongoDB and Redis
- **Testing:** Vitest, Testing Library, Supertest, Playwright

## Architecture

```text
apps/web         React app. Calls the API through the same origin.
apps/api         Express API, one module per feature under src/modules.
packages/shared  Response schemas and types used by both.
e2e              Browser tests against the production builds.
```

The API validates its configuration at startup, gives every request an ID and returns errors in one
format:

```json
{ "error": { "code": "NOT_FOUND", "message": "...", "requestId": "..." } }
```

All endpoints start with `/api/v1`.

| Endpoint                                             | Purpose                                         |
| ---------------------------------------------------- | ----------------------------------------------- |
| `GET /health`, `GET /health/ready`                   | Is the API running, and are its databases?      |
| `POST /auth/register`, `/auth/login`, `/auth/logout` | Start and end a session                         |
| `GET`, `PATCH /auth/me`                              | Your profile                                    |
| `POST /auth/password`                                | Change your password and sign out other devices |
| `GET`, `POST /organizations`                         | List your organizations or create one           |
| `GET`, `PATCH /organizations/:id`                    | View or rename an organization                  |
| `GET /organizations/:id/members`                     | List members                                    |
| `PATCH`, `DELETE /organizations/:id/members/:userId` | Change a role, remove a member or leave         |
| `GET`, `POST /organizations/:id/invitations`         | List or create invitations                      |
| `DELETE /organizations/:id/invitations/:id`          | Revoke an invitation                            |
| `GET /organizations/:id/audit-log`                   | List changes, newest first                      |
| `POST /invitations/preview`, `/invitations/accept`   | Use an invitation link                          |

Members and the audit log return pages. Pass `nextCursor` from one response as `?cursor=` in the
next request.

### Security

- Passwords are hashed with Argon2id. Session and invitation tokens are stored only as hashes.
- Sessions use an HttpOnly, SameSite cookie. Changes sent from other websites are refused.
- Every organization request checks membership in the API. Outsiders get "not found", so they
  cannot tell which organizations exist.
- Sign-ups and failed logins are limited per address.

## Setup

You need Node.js 22.22.2 or newer, and Docker.

```sh
corepack enable
pnpm install
cp .env.example .env
pnpm services:up
pnpm dev
```

If `corepack enable` needs administrator rights you don't have, use `npm install -g pnpm` instead.
Open http://127.0.0.1:5173. MongoDB uses port 27018 and Redis uses port 6380, so they do not clash
with servers you may already have installed. `pnpm services:down` stops them and keeps their data.

## Checks

| Command                 | What it does                                                      |
| ----------------------- | ----------------------------------------------------------------- |
| `pnpm format:check`     | Checks formatting                                                 |
| `pnpm lint`             | Runs ESLint                                                       |
| `pnpm typecheck`        | Runs TypeScript in strict mode                                    |
| `pnpm test`             | Runs API and web unit tests                                       |
| `pnpm test:integration` | Tests the API with real MongoDB and Redis (needs `services:up`)   |
| `pnpm build`            | Builds everything for production                                  |
| `pnpm test:e2e`         | Runs browser tests (needs `services:up` and `build` to run first) |

The first browser test run also needs `pnpm exec playwright install chromium`.

## Known limitations

- DevSync does not send email. Email addresses are not verified, invitation links are shared by
  hand, and a forgotten password cannot be reset.
- Rate limits are counted in memory, so they restart with the API and are not shared between
  several API instances.
- Accounts and organizations cannot be deleted yet. Audit log entries are kept indefinitely.

## AI development experience

Everything built so far was written with Claude Code. Code0 has not been used yet. Its use will be
recorded here as it happens.
