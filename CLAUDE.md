# Lift Log

Android app (Play Store name "Lift Log", package `com.khucthienphuc.liftlog`) to record the weight lifted per gym machine. Personal project. This file overrides `~/.claude/CLAUDE.md`.

## Repo layout

```
package.json, pnpm-workspace.yaml   pnpm 12 workspace root (scripts run across apps with pnpm -r)
tsconfig.base.json, eslint.config.mjs, .prettierrc.json, .nvmrc, .dockerignore   shared config
apps/api/      Fastify API (ESM), Dockerfile, docker-compose.yml, .env.example, .env.development
apps/mobile/   Expo app (blank TypeScript template, no router), eas.json, .env.example
docs/plans/    implementation plans (not Prettier-formatted): api/, mobile/, repo-wide plans at the root
docs/adr/      architecture decision records
.github/workflows/   api.yml, mobile.yml (path-filtered CI)
```

## Commands

Run from the repo root unless noted. All scripts below exist in the `package.json` files.

| Task                                  | Command                                                                                |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| Install                               | `pnpm install` (CI: `pnpm install --frozen-lockfile`)                                  |
| API dev (pretty logs, port 3000)      | `pnpm --filter @liftlog/api dev`                                                       |
| API run built output                  | `pnpm --filter @liftlog/api build` then `pnpm --filter @liftlog/api start`             |
| Mobile Metro (plain)                  | `pnpm --filter @liftlog/mobile start`                                                  |
| Mobile Metro for the dev client build | `pnpm --filter @liftlog/mobile start:dev-client`                                       |
| Mobile Metro for Expo Go              | `pnpm --filter @liftlog/mobile start:go`                                               |
| Lint                                  | `pnpm lint` (one app: `pnpm --filter <name> lint`)                                     |
| Typecheck                             | `pnpm typecheck`                                                                       |
| Test                                  | `pnpm test` (`jest --maxWorkers=50%` per app)                                          |
| Test with coverage                    | `pnpm test:coverage`                                                                   |
| Test in CI mode                       | `pnpm test:ci` (`jest --ci --coverage`, no new snapshots)                              |
| Build                                 | `pnpm build` (only the API has a `build` script) or `pnpm --filter @liftlog/api build` |
| Format                                | `pnpm format` (write) / `pnpm format:check`                                            |
| Mobile checks (in `apps/mobile`)      | `npx expo-doctor`, `npx expo export --platform android --output-dir dist`              |
| DB: new migration (ask the dev first) | `pnpm --filter @liftlog/api db:generate --name <snake_case_purpose>`                   |
| DB: migrate local (ask the dev first) | `pnpm --filter @liftlog/api db:migrate` (`DATABASE_URL` from `apps/api/.env` only)     |
| DB: migrate VPS (ask the dev first)   | `pnpm --filter @liftlog/api db:migrate:vps` (from `apps/api/.env.vps` only)            |

Package names: `@liftlog/api`, `@liftlog/mobile`.

Docker (ask the dev first; `docker compose config` is read-only): from the repo root `docker build -f apps/api/Dockerfile -t liftlog-api:local .`; in `apps/api`: `docker compose config` (read-only), `docker compose pull && docker compose up -d`.

Never run `eas login/init/build/submit`, push to GHCR or touch the VPS, Play Console or Google Cloud: the dev does these.

## Tech stack and versions

| Item           | Version / choice                                                                                                                                                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Node           | 24 (`.nvmrc`, `engines >=24 <25`)                                                                                                                                                                                                                                                                                                                            |
| pnpm           | 12.29.0 (`packageManager`); isolated linker (default); settings and `allowBuilds` in `pnpm-workspace.yaml`, no `.npmrc`                                                                                                                                                                                                                                      |
| TypeScript     | ~6.0.3 (root only), strict                                                                                                                                                                                                                                                                                                                                   |
| API            | Fastify ^5.12.8, built-in pino ^10.4.0 logging (`pino-pretty` dev only), Zod ^4.6 for env and route validation via `fastify-type-provider-zod` ^7, `fastify-plugin` ^6, Google ID token verification with `google-auth-library` ^11.4.1, ESM, `tsc` build to `dist/`                                                                                         |
| Mobile         | Expo SDK 58 (`expo ~58.1.5`), React Native 0.88.2 (New Architecture), React 19.3.0, `expo-dev-client ~58.0.23`, Google sign-in with `react-native-nitro-google-signin` ^2.3.1 (Android Credential Manager, needs `react-native-nitro-modules`), token storage with `expo-secure-store` ~58.0.4, `zod` ^4.6.7 (validation of public config and API responses) |
| Tests          | Jest 30; API `@swc/jest`; mobile `jest-expo` + React Native Testing Library                                                                                                                                                                                                                                                                                  |
| Lint / format  | ESLint ^9.39 (one shared flat config) + Prettier ^3.10                                                                                                                                                                                                                                                                                                       |
| Image / deploy | public GHCR image `ghcr.io/ktphuc1994/liftlog-api`, VPS with docker compose, nginx-proxy-manager                                                                                                                                                                                                                                                             |
| Database       | PostgreSQL 19 in its own compose project on the VPS (outside this repo; `postgres` network, `127.0.0.1:5432`, DBeaver via SSH tunnel); the API uses Drizzle ORM 0.45.4 on `pg` 8.23.1; SQL migrations from drizzle-kit 0.31.11 are committed in `apps/api/drizzle/` and applied by the dev (no startup migrator)                                             |
| Mobile builds  | EAS: `development` (dev client APK), `preview` (APK), `production` (`.aab`, Play internal track)                                                                                                                                                                                                                                                             |

Version rules:

- ESLint 9 and TypeScript 6.0 are pinned because Expo SDK 58 lint plugins and typescript-eslint do not support ESLint 10 / TypeScript 7. Versions follow the Expo SDK.
- Expo-managed packages are installed with `npx expo install`.
- No package or version change without a ticket.

## Code standards

- TypeScript strict; no `any` without a reason comment; ESLint and Prettier clean; files under ~300-400 lines; JSDoc on exported functions and classes; "why" comments only.
- API: one Fastify plugin per route group with Zod schemas for request and response (`fastify-type-provider-zod`; env vars are validated with Zod in `src/config.ts`); `buildApp()` has no side effects (server start is in `server.ts`); relative imports use the `.js` extension (NodeNext).
- API: no `import.meta` and no top-level `await`. The API runs as ESM but Jest compiles it to CommonJS with `@swc/jest`; ESLint `no-restricted-syntax` enforces this.
- API: only repositories (`src/db/repositories`) and `runInTransaction` (`src/db/transaction.ts`) use the Drizzle database (`db.db` from `src/db/client.ts`); routes and services never query directly. Failed queries leave that layer only as `DbError` (`src/errors/`).
- API: errors live in `src/errors/` (`AppError` for expected failures, `DbError`, and the plugin with the error and 404 handlers); import them from `../errors/index.js`.
- Mobile: screens in `src/screens`, pure logic in `src/utils`. API calls are grouped by resource in `src/api/<resource>/` (`<resource>.ts`, `<resource>.schemas.ts` with the Zod schemas and their types, and tests); the shared client is `src/api/client.ts`; no `index.ts` barrels. Public config only through `EXPO_PUBLIC_*` vars (bundled into the app: never secrets). Public config is read and validated in `src/config.ts`; `EXPO_PUBLIC_API_URL` is the API base URL; the Android emulator reaches the host as `10.0.2.2`.
- Mobile: a new native library (added with `npx expo install`) needs a new dev client build.

## Logging (apps/api)

- Inside handlers use `request.log`; outside requests use `createLogger(bindings)` from `src/lib/logger.ts`. Never `console.log` (ESLint `no-console`).
- Never log secrets, tokens, passwords or full auth headers; redaction is a safety net, not permission.
- Production logs are one JSON object per line on stdout (pretty only when `NODE_ENV=development`). Keep messages in `msg` and context in fields (`reqId`, `level`, `msg`, `service`), not string-concatenated.
- Every request has `reqId` (valid `x-request-id` header or a generated UUID), returned in the `x-request-id` response header.
- 5xx are logged at `error` with the error object; 4xx at `info`/`warn`. Error responses carry no stack in production.
- Storage: Docker `json-file` with rotation on the VPS (local copy) plus Grafana Loki, collected by Grafana Alloy from containers labelled `logging=loki` (stack runs outside this repo; keep the label).

## Testing

- API: `jest.config.cjs`, `@swc/jest` to CommonJS, `testEnvironment: node`, routes tested with `app.inject()`. swc does not type-check: type safety comes from `tsc --noEmit` (`pnpm typecheck`). An ESM-only dependency under test needs a `transformIgnorePatterns` exception (as done for `cookie`) or a mock.
- Mobile: `jest.config.js`, preset `jest-expo`, components with React Native Testing Library. Start with `src/screens/WelcomeScreen.test.tsx`.
- Tests live next to the code (`*.test.ts` / `*.test.tsx`). `clearMocks` and `restoreMocks` are true; Jest cache is on (CI caches `.cache/jest-<app>` through `--cacheDirectory`).
- Coverage: `coverageProvider: v8`, threshold 80% for lines, branches, functions and statements (`coverageThreshold.global` in each Jest config; the project setting wins unless the dev changes it). API excludes `src/server.ts` from coverage (checked by hand).
- Not set up: integration and e2e tests. Welcome screen on a device is checked by the dev by hand.

## Environments

| Environment       | URL                                                            | Notes                                                                                                                                                                                          |
| ----------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local API         | `http://localhost:3000`                                        | `apps/api/.env` from `.env.example`; `pnpm --filter @liftlog/api dev` loads `apps/api/.env` if present, then the tracked `apps/api/.env.development` last (`NODE_ENV=development`, no secrets) |
| Local mobile      | Expo Go or dev client on phone/emulator                        | `apps/mobile/.env` from `.env.example` (`EXPO_PUBLIC_API_URL`)                                                                                                                                 |
| Production API    | `https://liftlog-api.khucthienphuc.name.vn` (health `/health`) | VPS, `apps/api/docker-compose.yml`, public GHCR image, behind nginx-proxy-manager                                                                                                              |
| Production mobile | Google Play internal track                                     | Built with EAS                                                                                                                                                                                 |

- nginx-proxy-manager (outside this repo): Let's Encrypt with Force SSL, forwards to `liftlog-api:3000` on the external proxy network (`PROXY_NETWORK`, default `nginx-proxy`), sets `X-Request-Id` and `X-Forwarded-*`. The API sets `trustProxy: true` because the container publishes no host port.
- Central logs: Loki + Alloy + Grafana compose project outside this repo; Grafana only via nginx-proxy-manager with access control or an SSH tunnel.
- CI (`.github/workflows/api.yml`, `mobile.yml`): `check` jobs on pull requests and on pushes to `main` / `release/**`; `image` push to GHCR on `main` (tags `sha-*`, `latest`) and on `release/**` (tags `sha-*`, `release-vX.Y.Z`; production sets `API_IMAGE` to that tag); `cleanup`, `deploy`, `smoke` and the mobile `build-and-submit` are disabled or manual placeholders.
- No secret values in this file.

## Client policy

Personal project: no AI-use restrictions beyond never committing secrets (`.env` files, keystores, Google service account JSON, tokens). The API image is public, so nothing secret goes into it.

## Git policy

- Release-branch flow: short-lived feature branches off the current release branch (now `release/v1.0.0`), pull requests to that release branch. Production is deployed from the release branch; after the production release it is merged to `main` with a pull request. `main` stays the GitHub default branch, so pick the release branch as the PR base.
- Commit format: Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `ci:`), e.g. `feat(api): add machines route`.
- Who commits: the agent commits only after the reviewer and after the dev has reviewed the code and says commit. The agent leaves changes unstaged: the dev stages each file after reviewing it, and the agent commits only what is staged. Push: never by the agent; the dev pushes.
- Git account: Robin Khuc / khucthienphuc@gmail.com (global config).

## Remote test (QAT/UAT)

None. Agents work locally only and never touch production.

## Docs

- `docs/plans/`: plans (`YYYY-MM-DD-<slug>.md`), one plan per source: `docs/plans/api/` for `apps/api`, `docs/plans/mobile/` for `apps/mobile`; a plan that spans the whole repo (workspace, CI, shared config) stays at the `docs/plans/` root; `docs/adr/`: ADRs; `README.md`: setup and VPS notes.
- Skills per framework: none installed (no `.ai/skills/`). Gap for Fastify 5, Expo SDK 58 and Jest 30: build from the code, this file and the official docs of the exact version.

## Domain glossary

TBD: the dev confirms each term. No business rules are defined yet.

| Term           | Meaning |
| -------------- | ------- |
| machine        | TBD     |
| exercise       | TBD     |
| set            | TBD     |
| rep            | TBD     |
| weight         | TBD     |
| unit (kg / lb) | TBD     |
