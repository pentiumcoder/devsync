# DevSync

An engineering collaboration and workflow platform built with the MERN stack. DevSync is being
built to bring pull requests, reviews and CI runs from a team's GitHub repositories into one place.

## Status

The foundation is in place: a React app, an Express API, MongoDB and Redis, with automated checks.
The app currently shows one page, a live status check of its services. Accounts, organizations and
the GitHub integration are not built yet.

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

| Endpoint                   | Purpose                                                            |
| -------------------------- | ------------------------------------------------------------------ |
| `GET /api/v1/health`       | Is the API process running?                                        |
| `GET /api/v1/health/ready` | Are MongoDB and Redis reachable? Returns 503 if either one is not. |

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

## AI development experience

The project foundation was written with Claude Code. Code0 has not been used yet. Its use will be
recorded here as it happens.
