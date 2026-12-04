# Postgres Garden

A browser-based PostgreSQL development environment built on a full VSCode workbench. Write, run, and visualize SQL queries with the same editor experience you'd get in desktop VSCode — extensions, themes, keybindings, and all.

## Features

- **Full VSCode in the browser** — a real editor with extensions, themes, keybindings, and command palette
- **SQL notebooks** — write and run queries in notebook cells, see results inline
- **Query plan visualization** — visualize EXPLAIN plans to understand how your queries perform
- **Persistent workspace** — your files and editor state are saved across sessions

## Tech Stack

- **Runtime**: [Bun](https://bun.sh)
- **Server**: Effect HTTP (`effect/http`, `effect/http-api`) on Bun, with SSR
- **Client**: VSCode workbench + Vite
- **Database**: PostgreSQL 17, managed via [Kysely](https://kysely.dev) query builder + [Graphile Migrate](https://github.com/graphile/migrate)
- **Cache**: [Valkey](https://valkey.io) (Redis-compatible)
- **Background jobs**: [Graphile Worker](https://github.com/graphile/worker)
- **UI**: [Effect UI](https://ui.effect.website/) for the app shell, the webviews and the notebook renderer
- **Notebook renderer**: Effect UI, plus the vendored Vue [pev2](https://github.com/dalibo/pev2) plan visualizer (Shadow DOM, Vite lib mode)

## Prerequisites

- [Bun](https://bun.sh) (v1.x+)
- [Docker](https://docs.docker.com/get-docker/) and Docker Compose (for PostgreSQL and Valkey)

## Getting Started

```bash
# Clone the repo
git clone https://github.com/danielfgray/postgres.garden.git
cd postgres.garden

# One-command setup: generates .env, starts Docker services,
# initializes the database, and runs migrations
bun run init

# Start development (runs server, db watcher, workers, typechecker, etc.)
bun run dev
```

The dev server starts at `http://localhost:3010`, the `PORT` that `bun run init` writes to `.env`.

Mail stays in memory on the dev server (`MAIL_PROVIDER=capture` in the generated `.env`): no message leaves the machine, and `GET /api/testing/mailTo?to=<address>` returns what was sent, links included. Set `MAIL_PROVIDER=ethereal` to preview rendered mail at ethereal.email instead; the e2e suite refuses to run against it.

### What `bun run init` does

1. **`env:init`** — generates a `.env` file with random passwords and sensible defaults
2. **`db:setup`** — brings up the shared Postgres cluster (`ops dev db up`), Valkey, and runs migrations
3. **`worker:schema`** — sets up the Graphile Worker job schema

### Manual setup (step by step)

```bash
bun install
bun run env:init          # Generate .env
bun run db:up             # Shared ops Postgres (ops-dev-pg17) + Valkey
bun run db:latest         # Apply migrations against the shared cluster
bun run worker:schema     # Initialize worker schema
bun run dev               # Start dev server
```

## Scripts

| Command            | Description                                                                        |
| ------------------ | ---------------------------------------------------------------------------------- |
| `bun run dev`      | Start all dev processes (server, db watch, typechecker, tests, renderer, webviews) |
| `bun run build`    | Production build (server + client + renderer + webviews)                           |
| `bun run start`    | Start production server                                                            |
| `bun lint`         | Run ESLint                                                                         |
| `bun typecheck`    | Run TypeScript type checking                                                       |
| `bun test`         | Run unit + e2e tests                                                               |
| `bun run db:reset` | Reset database and re-run all migrations                                           |
| `bun run db:types` | Regenerate TypeScript types from database schema                                   |

## Project Structure

```
server/             Bun + Effect HTTP backend
  index.ts          Entry point: Valkey client and platform, then launch
  runtime.ts        The layer graph: routes, services, worker, listener
  pages.ts          Browser app: Vite in dev, dist/ in prod, HTML shell
  rateLimit.ts      Per-caller limits on the auth and email endpoints
  db.ts             Kysely pools: the owner and authenticator handles
  requestDatabase.ts  One visitor transaction per request, with RLS context
  databaseErrors.ts   The HTTP answer to each Postgres code a query can fail with
  failureBoundary.ts  Logs each unexpected failure once and answers 500 with its trace id
shared/             Code the browser and the server share
  httpApi.ts        The API contract; one group per feature in api/
src/
  loader.tsx        Client entry point and boot sequence
  setup.*.ts        VSCode service overrides
  features/         Feature modules (auth, notebooks, playground, etc.)
    notebook/
      renderer/     Effect UI notebook renderer (Shadow DOM)
worker/             Graphile Worker tasks, crontab, mail; the server runs them
migrations/         Graphile Migrate SQL migrations
scripts/            Setup and build scripts
```
