# DevSync

DevSync shows an engineering team what is happening across its GitHub repositories. Pull requests,
reviews and CI runs are spread over many repositories on GitHub. DevSync brings them into one place,
shows what is waiting for a review, and tells people when a build breaks.

It is a full-stack TypeScript application built with MongoDB, Express, React and Node.js.

![Overview page with open pull requests, the success rate of recent runs and the latest failures](docs/screenshots/overview.png)

## Features

- **Accounts:** sign up, sign in, change your name or password, link your GitHub account
- **Organizations:** create several, switch between them, invite people with a single-use link
- **Four roles,** enforced by the API, with an audit log of every change
- **GitHub connection** through a read-only GitHub App, with a choice of which repositories to track
- **Pull requests:** filter by state, review, repository and author, and see each one's reviews
- **Workflow runs:** follow GitHub Actions results across repositories
- **Overview:** open pull requests, what is waiting for review, and the recent success rate
- **Notifications** about requested reviews, reviews and merges of your pull requests, and failures
- **Stays current** through GitHub webhooks, with an hourly sync in case one is missed

### Roles

| Action                                            | Admin | Team lead | Developer | Viewer |
| ------------------------------------------------- | ----- | --------- | --------- | ------ |
| See repositories, pull requests, runs and members | Yes   | Yes       | Yes       | Yes    |
| Track and sync repositories                       | Yes   | Yes       | No        | No     |
| Connect GitHub                                    | Yes   | No        | No        | No     |
| Invite people, change roles, remove members       | Yes   | No        | No        | No     |
| Rename the organization and see the audit log     | Yes   | No        | No        | No     |

Developer and Viewer have the same access for now. Private repositories are only shown to members
who can read them on GitHub, whatever their role. An organization always keeps at least one admin.

## Screenshots

These show the built-in sample data. The overview page is at the top of this file.

|                          Pull request                           |                        Workflow runs                         |
| :-------------------------------------------------------------: | :----------------------------------------------------------: |
| ![Pull request with reviews](docs/screenshots/pull-request.png) | ![List of workflow runs](docs/screenshots/workflow-runs.png) |

## Technologies

- **Web:** React, Vite, Tailwind CSS, TanStack Query, React Router, React Hook Form
- **API:** Node.js, Express, Mongoose, Zod, Pino, OpenAPI
- **Data:** MongoDB for everything that is stored, Redis with BullMQ for background jobs
- **Testing:** Vitest, Testing Library, Supertest, Playwright
- **Tools:** TypeScript in strict mode, pnpm, ESLint, Prettier, Docker, GitHub Actions

## Setup and installation

You need [Docker](https://www.docker.com/products/docker-desktop/). For development you also need
Node.js 22.22.2 or newer.

```sh
git clone https://github.com/pentiumcoder/devsync.git
cd devsync
```

That is all you need to try it. For development, also run:

```sh
corepack enable
pnpm install
cp .env.example .env
```

If `corepack enable` needs administrator rights you don't have, use `npm install -g pnpm` instead.

## Running the application

### Just try it

```sh
docker compose --profile app up -d --build --wait
docker compose exec app node dist/demo/seed.js
```

Open http://127.0.0.1:4000 and sign in with `demo@example.test` and the password
`devsync-sample-data`. Stop it with `docker compose --profile app down`. Your data is kept.

### Develop

```sh
pnpm services:up
pnpm demo:seed
pnpm dev
```

Open http://127.0.0.1:5173 and sign in with the sample account above, or create your own.

MongoDB uses port 27018 and Redis uses port 6380, so they do not clash with servers you may already
have. Stop the app container first if it is running, because both use port 4000.

### Connect real repositories

This needs a GitHub App. [Connecting DevSync to GitHub](docs/github-app.md) explains how to create
one, and exactly what DevSync copies.

## Architecture

```text
Browser ──> API (Express) ──> MongoDB
                │                ▲
                ▼                │
              Redis ──> Background jobs ──> GitHub API
                ▲
GitHub ─webhook─┘  (stored in MongoDB first, then queued)
```

```text
apps/web         React app, one folder per feature under src/features
apps/api         Express API, one folder per feature under src/modules
packages/shared  Validation rules, response types and the permission table, used by both
e2e              Browser tests
```

The API and the background jobs are one codebase and run in one process by default. Set
`PROCESS_ROLE` to `api` or `worker` to run them separately.

Some decisions worth knowing about:

- **Organizations are isolated in one place.** Every organization address first loads the caller's
  membership, and services need that proof to run. Outsiders get "not found" rather than "forbidden",
  so they cannot tell which organizations exist.
- **Webhooks are stored before they are answered.** The work happens in a job that is tried up to
  five times. If Redis is down, the stored event is found and queued a little later. Admins can see
  events that failed and run them again.
- **Events may arrive twice or out of order.** Saving only replaces an older version, so repeating
  or reordering events gives the same result.
- **No GitHub tokens are stored.** DevSync creates short-lived ones when it needs them.

### API documentation

Run the app and open `/api/docs` for interactive documentation, or `/api/docs/openapi.json` for the
OpenAPI description. Errors always have the same shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "...", "requestId": "..." } }
```

### Security

- Passwords are hashed with Argon2id. Session and invitation tokens are stored only as hashes.
- Sessions use an HttpOnly, SameSite cookie, and changes sent from other websites are refused.
- Webhook signatures are checked against the exact bytes received.
- Sign-ups and failed logins are limited per address. Logs leave out headers, bodies and addresses'
  query strings.

### What the figures mean

| Figure                      | Definition                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| Open pull requests          | Open ones, including drafts, in tracked repositories you can see                                        |
| Waiting for review decision | Open and not a draft, where nobody's latest decision is an approval or a request for changes            |
| Successful runs             | Of the runs started in the last 7 days that succeeded or failed. Cancelled and skipped ones don't count |

## Tests

| Command                 | What it does                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------- |
| `pnpm format:check`     | Checks formatting                                                                  |
| `pnpm lint`             | Runs ESLint                                                                        |
| `pnpm typecheck`        | Checks types                                                                       |
| `pnpm test`             | Unit tests for the API and the web app                                             |
| `pnpm test:integration` | API tests with real MongoDB and Redis, and a simulated GitHub. Needs `services:up` |
| `pnpm build`            | Builds everything for production                                                   |
| `pnpm test:e2e`         | Browser tests on desktop and phone sizes. Needs `services:up` and `build` first    |

The first browser test run also needs `pnpm exec playwright install chromium`. No test contacts the
real GitHub.

## Running it on a server

The Docker image serves the web app and the API together. It needs `MONGODB_URI` (a replica set,
because DevSync uses transactions) and `REDIS_URL`. `.env.example` lists every setting. Put it
behind HTTPS, which the sign-in cookie requires, and set `TRUST_PROXY` to the number of proxies in
front of it. Use `/api/v1/health` to check that the process runs, and `/api/v1/health/ready` to
check that it can serve requests.

## Known limitations

- The GitHub connection has been tested against a simulated GitHub, not yet against the real one.
- Very large repositories are copied partly: at most 2,000 entries per list and sync.
- Members see changes within about a minute, because pages refresh themselves on a timer.
- If someone loses access to a private repository on GitHub, DevSync notices at the next sync,
  within about an hour.
- DevSync does not send email. Email addresses are not verified, invitation links are shared by
  hand, and a forgotten password cannot be reset.
- Rate limits are counted in memory, so several API instances each count on their own.
- Accounts and organizations cannot be deleted yet. Audit log entries are kept indefinitely,
  webhook events for 30 days and notifications for 90 days.

## AI development experience

Claude and ChatGPT were used during development, including for planning and design. The Code0
extension for VS Code was used, with Claude as its AI provider, to test, understand and refactor the
code.

### Tasks done with Code0

1. **Testing role permissions.** Code0 wrote the 39 tests in
   [roles.integration.test.ts](apps/api/test/roles.integration.test.ts), which check every
   organization endpoint that existed at the time for all four roles. To verify them, viewers were
   given access to the audit log on purpose. Before these tests existed, nothing failed, which showed
   the gap. With them in place, a test failed as it should. The change was then undone.

2. **Understanding the webhook flow.** Code0 traced a GitHub webhook from arrival to notification and
   named the files involved. Most of it was right. Checking its answer against
   [job-queue.ts](apps/api/src/modules/jobs/job-queue.ts) showed that it had one schedule wrong: lost
   work is recovered every minute, not every hour. No code was
   changed.

3. **Refactoring the Members page.** Code0 moved
   [members-page.tsx](apps/web/src/features/members/members-page.tsx) onto the list component that
   other pages share, which removed a second copy of the loading, error and paging code. To verify
   it, the list was checked in the running app, a role was changed and a member was removed. Both
   changes appeared in the audit log. The page works as before.
