# Lift Log

Android app to record the weight lifted on each gym machine, plus a small Fastify API.

## Layout

| Path                | Content                                               |
| ------------------- | ----------------------------------------------------- |
| `apps/api`          | Fastify 5 back-end (TypeScript, pino logging, Docker) |
| `apps/mobile`       | Expo SDK 58 React Native app (TypeScript)             |
| `docs/plans`        | Implementation plans                                  |
| `docs/adr`          | Architecture decision records                         |
| `.github/workflows` | CI placeholders per app                               |

The apps are added by the scaffold plan in `docs/plans/2026-12-11-monorepo-scaffold.md`.

## Prerequisites

- Node 24 (`.nvmrc`)
- pnpm 12.29.0, pinned by `packageManager` in `package.json` (use `corepack enable` or a global install)

## Commands (repo root)

```sh
pnpm install            # install all workspaces
pnpm lint               # eslint in every app
pnpm typecheck          # tsc --noEmit in every app
pnpm test               # jest in every app
pnpm build              # build every app
pnpm format             # prettier --write .
pnpm format:check       # prettier --check .
```

## Mobile: dev client vs Expo Go

`apps/mobile` has `expo-dev-client` installed.

```sh
pnpm --filter @liftlog/mobile start:dev-client   # expo start --dev-client (development build)
pnpm --filter @liftlog/mobile start:go           # expo start --go (Expo Go)
```

- Dev client: build the APK once with `eas build -p android --profile development`, install it, then start Metro with `start:dev-client`. Rebuild it when native dependencies change.
- Expo Go: convenient while the app has no custom native code.
- `EXPO_PUBLIC_API_URL` is in `apps/mobile/.env.example` (placeholder, not wired yet).

## Production API

Base URL `https://liftlog-api.khucthienphuc.name.vn`, health check at `/health`.

## API: configuration and database

For local development copy `apps/api/.env.example` to `apps/api/.env`; on the VPS set the same variables in the `.env` next to the compose file. The sign-in and database variables:

| Variable            | Required | Meaning                                                                        |
| ------------------- | -------- | ------------------------------------------------------------------------------ |
| `DATABASE_URL`      | yes      | `postgres://` URL of the limited `liftlog` role                                |
| `GOOGLE_CLIENT_IDS` | yes      | Accepted Google OAuth client IDs, comma-separated (today the Web client ID)    |
| `SESSION_IDLE_DAYS` | no       | Days without use before a session expires (default 90, at most 365)            |
| `SESSION_MAX_DAYS`  | no       | Longest life of a session after sign-in (default 365, at least the idle value) |

Migrations are SQL files in `apps/api/drizzle/`. Nothing applies them at startup: run them by hand, before deploying an image that needs the new schema.

```sh
pnpm --filter @liftlog/api db:migrate       # local database, DATABASE_URL from apps/api/.env
pnpm --filter @liftlog/api db:migrate:vps   # VPS database, DATABASE_URL from apps/api/.env.vps
```

Both read the URL from that file only, never from the shell. For the VPS, open an SSH tunnel first (`ssh -N -L 15432:127.0.0.1:5432 <user>@<vps>`) and point `.env.vps` at `127.0.0.1:15432`.

## API: Docker and VPS deploy

The API ships as a public image `ghcr.io/ktphuc1994/liftlog-api` (no secrets inside; config only from env). The build context is the repo root.

```sh
docker build -f apps/api/Dockerfile -t liftlog-api:local .   # from the repo root
docker compose -f apps/api/docker-compose.yml config         # render and check the compose file
```

On the VPS (details in the header of `apps/api/docker-compose.yml`):

1. `cp .env.example .env` next to the compose file and edit it.
2. The external nginx-proxy-manager network must exist (`docker network create nginx-proxy` if missing; the name comes from `PROXY_NETWORK`, default `nginx-proxy`).
3. `docker compose pull && docker compose up -d`.
4. In nginx-proxy-manager add a proxy host for `liftlog-api.khucthienphuc.name.vn` forwarding to `liftlog-api:3000`, with a Let's Encrypt certificate, Force SSL and the `X-Request-Id` / `X-Forwarded-*` headers.
5. Check `https://liftlog-api.khucthienphuc.name.vn/health`.

The container publishes no host port and carries the labels `logging=loki` and `service=liftlog-api` for the central Loki stack (managed outside this repo); Docker `json-file` logs are rotated (10m x 5).

## More

See [CLAUDE.md](CLAUDE.md) (project rules, added in the scaffold plan) and [docs/](docs/).
