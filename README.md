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

## Mobile: configuration and dev client

Copy `apps/mobile/.env.example` to `apps/mobile/.env` and fill it in. Both values are required and are bundled into the app, so never put secrets there.

| Variable                           | Meaning                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_API_URL`              | API base URL (see below)                                                                        |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Google OAuth client ID of type "Web application"; also list it in the API's `GOOGLE_CLIENT_IDS` |

For a local API, `EXPO_PUBLIC_API_URL` depends on where the app runs:

- Android emulator: `http://10.0.2.2:3000`.
- Physical phone: the PC's LAN IP, for example `http://192.168.x.x:3000`, with the phone and the PC on the same network.

Where the values come from:

- Dev client: loads its JavaScript and the `EXPO_PUBLIC_*` values from the local Metro server, which reads `apps/mobile/.env`. Restart Metro after editing that file.
- EAS `preview` and `production` builds: bundle the JavaScript and take the values from the `env` block of their profile in `apps/mobile/eas.json`.

```sh
pnpm --filter @liftlog/mobile start:dev-client   # expo start --dev-client (development build)
```

- Dev client: build the APK once with `eas build -p android --profile development`, install it, then start Metro with `start:dev-client`. Build and install it again after adding a native library.
- Expo Go cannot run the app: the Google sign-in library creates its native object as soon as it is imported. The app has no Expo Go script.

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
