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

## Production API

Base URL `https://liftlog-api.khucthienphuc.name.vn`, health check at `/health`.

## More

See [CLAUDE.md](CLAUDE.md) (project rules, added in the scaffold plan) and [docs/](docs/).
