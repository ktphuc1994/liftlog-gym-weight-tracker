# Lift Log monorepo scaffold (pnpm workspace: Fastify API + Expo mobile)

- **Status:** Done
- **Date:** 2026-12-11 (updated 2026-12-11 with dev decisions: GHCR (public), ESLint 9, Jest in both apps, ESM build + CJS tests for the API, pnpm 12, pino logging, nginx-proxy-manager, PostgreSQL placeholder, EAS runbook; then expo-dev-client, API domain `liftlog-api.khucthienphuc.name.vn`, central logs via Loki outside the repo)
- **Scope:** Scaffold a pnpm workspace monorepo with a Fastify TypeScript API (`/health` only, structured pino logging, Dockerised for a VPS behind nginx-proxy-manager) and an Expo TypeScript mobile app (Welcome screen only, EAS profiles), shared lint/format/test tooling, placeholder CI workflows and a project CLAUDE.md.
- **Repo:** `D:\my-projects\fastify-react-native-liftlog-gym-weight-tracker` (remote `git@github.com:ktphuc1994/liftlog-gym-weight-tracker.git`, branch `main`)
- **Related plans:** none. This single plan covers the workspace root, `apps/api` and `apps/mobile`: a dev-approved exception to "one plan per source" for the initial scaffold only. Later features get one plan per app.

## Requirements

### Functional
- **FR-1** pnpm workspace with two packages: `apps/api` (Fastify back-end) and `apps/mobile` (Expo React Native front-end). pnpm 12.29.0 is pinned through root `package.json` `packageManager`. Root scripts run lint, typecheck, test and build across workspaces (`pnpm -r` / `--filter`).
- **FR-2** API: `GET /health` returns HTTP 200 with JSON body `{ "status": "ok" }`.
- **FR-3** API: app factory `buildApp()` is separate from server start (`server.ts`), so routes are testable with `app.inject()` without opening a port.
- **FR-4** API: configuration from env vars `PORT`, `HOST` (default `0.0.0.0`), `LOG_LEVEL`, `NODE_ENV`.
- **FR-5** API: graceful shutdown on `SIGTERM` and `SIGINT` (`app.close()` then exit), logged through the logger.
- **FR-6** Mobile: one "Welcome" screen. App config: name `Lift Log`, slug `liftlog`, `android.package` `com.khucthienphuc.liftlog`.
- **FR-7** Mobile: `eas.json` with `development` (dev client build: `developmentClient: true`, internal APK), `preview` and `production` profiles; `production` builds an Android App Bundle (`.aab`) for Google Play. `expo-dev-client` is installed; a script starts Metro for the dev client, and Expo Go stays usable through a separate script if the SDK 58 docs allow.
- **FR-12** Mobile: `apps/mobile/.env.example` with an `EXPO_PUBLIC_API_URL` placeholder (production `https://liftlog-api.khucthienphuc.name.vn`, local `http://localhost:3000`, Android emulator `http://10.0.2.2:3000`). Not used by any code in the scaffold; the Welcome screen stays static.
- **FR-8** Docker for the API only: multi-stage `apps/api/Dockerfile` (workspace-aware pnpm install, non-root user, Node 24, `HEALTHCHECK` on `/health`), `apps/api/docker-compose.yml` for a VPS (no host port by default, joins the external proxy network shared with nginx-proxy-manager, `json-file` log rotation, commented PostgreSQL placeholder), root `.dockerignore`. No Docker for mobile.
- **FR-9** GitHub Actions placeholders with path filters: `.github/workflows/api.yml` (check, build and push image to GHCR, GHCR cleanup job disabled, TODO deploy over SSH) and `.github/workflows/mobile.yml` (check; manual TODO EAS build and submit).
- **FR-10** Root `CLAUDE.md` with the content specified in Phase 6; root `README.md`, `.gitignore`, `.gitattributes`, `.editorconfig`, `apps/api/.env.example`.
- **FR-11** API logging (Fastify built-in pino, no other logger): `src/lib/logger.ts` exports logger options (level, dev-only pretty output, redaction, ISO time, base fields), request-id handling (`x-request-id` honoured or generated, echoed in the response) and `createLogger(bindings)` for code outside a request. `buildApp` sets an error handler (5xx logged at `error`, 4xx at `info`/`warn`, safe JSON body, no stack in production) and a JSON 404 handler.

### Non-functional / constraints
- TypeScript strict in both apps. Node 24 (local 24.14.0) in `.nvmrc`, `engines`, Docker image and CI.
- Versions as resolved in Context (resolved 2026-12-11 with `npm view`); Expo-managed deps installed with `npx expo install` so they match SDK 58.
- Unit runner Jest 30 in both apps (dev decision): `@swc/jest` transform in `apps/api`, `jest-expo` preset in `apps/mobile`. Coverage provider `v8` (built into Jest), threshold 80% (lines, branches, functions, statements) unless the dev decides otherwise.
- API runtime is ESM (`"type": "module"`, NodeNext, `tsc` build); API tests run as CommonJS compiled by swc (dev decision). Therefore API source must not use `import.meta` or top-level `await` (enforced by ESLint, see Design).
- Test speed/reliability: Jest cache on (cached in CI together with the pnpm store), `--maxWorkers=50%` locally, `--ci` in CI (no new snapshots written), `clearMocks: true`, `restoreMocks: true`.
- Logs: JSON on stdout in production (pretty only when `NODE_ENV=development`); no secrets or tokens in logs (redaction); no `console.log` in `apps/api`.
- No secrets committed: `.env` ignored, only `.env.example` tracked. The GHCR image is public, so it must contain no secrets (config comes only from env at runtime).
- Docker commands (`docker build`, `docker compose up`) are state-changing: the verifier asks the dev before running them. `docker compose config` only renders config and is read-only.
- `eas login`, `eas init`, `eas build`, `eas submit`, pushing to GHCR, Play Console, Google Cloud and any VPS action are done by the dev (see Dev runbook), never by an agent.

### Acceptance criteria
- **AC-1** Given a fresh clone with Node 24 and pnpm 12.29.0, when `pnpm install --frozen-lockfile` runs at the root, then it succeeds and installs both workspaces.
- **AC-2** Given the installed workspace, when `pnpm lint`, `pnpm typecheck` and `pnpm test` run at the root, then each exits 0 for both apps.
- **AC-3** Given the API running locally (`pnpm --filter @liftlog/api dev`), when `GET http://localhost:3000/health` is called, then the response is 200 with `{"status":"ok"}`, `Content-Type: application/json` and an `x-request-id` response header.
- **AC-4** Given the API process running, when it receives `SIGINT` or `SIGTERM`, then it logs shutdown through the logger, closes the server and exits with code 0.
- **AC-5** Given the mobile app, when `npx expo-doctor` runs in `apps/mobile`, then no check fails; when `npx expo export --platform android` runs, then the bundle is produced; when the Welcome screen render test runs, then it finds the "Lift Log" text; when the dev opens the app (Expo Go or emulator), then the Welcome screen shows "Lift Log".
- **AC-6** Given Docker (with dev confirmation), when the API image is built from the repo root and started with `docker compose`, then the container runs as a non-root user and becomes `healthy`.
- **AC-7** Given a push touching only `apps/mobile/**`, then only `mobile.yml` triggers; touching only `apps/api/**`, then only `api.yml` triggers.
- **AC-8** Given API source containing `import.meta` or a top-level `await`, when `pnpm --filter @liftlog/api lint` runs, then it fails with the `no-restricted-syntax` message.
- **AC-9** Given a request with header `x-request-id: abc-123`, when it hits the API, then the response carries `x-request-id: abc-123` and the request log lines carry `reqId` `abc-123`; given no header (or an invalid one), then a UUID is generated and returned.
- **AC-10** Given a route that throws an unexpected error with `NODE_ENV=production`, when called, then the response is 500 JSON without a stack trace and the error is logged at `error` with the request id; given an unknown route, then the response is 404 JSON.
- **AC-11** Given `apps/api/docker-compose.yml`, when `docker compose config` renders it, then the `api` service has no published `ports`, joins the external proxy network, uses the `json-file` driver with `max-size: 10m`, `max-file: "5"`, and carries labels `logging: loki` and `service: liftlog-api`.
- **AC-12** Given `apps/mobile`, when `npx expo config --type public` runs, then `expo-dev-client` is resolved for SDK 58 and `eas.json` `build.development` has `developmentClient: true`, `distribution: internal`, `android.buildType: apk`.

### Non-goals
- Database implementation (schema, client, migrations), persistence, auth, domain features (machines, exercises, sets). Only a commented PostgreSQL placeholder is added.
- nginx-proxy-manager installation/config (managed outside this repo), real deployment, real EAS build/submit, store listing.
- Central log stack configuration (Loki + Alloy + Grafana compose project, Alloy config, LogQL, retention): runs outside this repo; only the container labels Alloy selects on are added here.
- Wiring the mobile app to the API (`EXPO_PUBLIC_API_URL` is a placeholder only).
- iOS target. Docker for the mobile app. E2E tests (Detox/Maestro).

## Context

### Detected framework, version, template, documents
| Item | Value |
| --- | --- |
| Repo state | Empty: `README.md` (empty), empty `docs/`, one commit `ccacffe initial commit`. No project CLAUDE.md, no manifests. |
| Templates | `apps/api`: `js-be-node.md` (Fastify). `apps/mobile`: `js-fe-csr.md` + `fe-common.md` (closest fit; Expo React Native is client-rendered, but browser/route checks are replaced with Expo checks). Template phases (data, data access, API contract, state) mostly do not apply to an empty scaffold and are dropped. |
| Project documents | None yet. Global team agreement (`~/.claude/CLAUDE.md`) applies; Phase 6 creates the project CLAUDE.md. Plans live in `docs/plans/` (dev decision). |
| Toolchain (local) | Node 24.14.0 (corepack 0.34.6), pnpm 10.6.2 (dev aligns to 12.29.0 themself, see Dev runbook), Docker 29.9.2, eas-cli installed, Windows 11 |

### Resolved versions (2026-12-11, `npm view <pkg> version` / dist-tags / template manifests)
| Package | Version to use | Where | Notes |
| --- | --- | --- | --- |
| Node | 24 (`.nvmrc`: `24`; `engines.node`: `>=24 <25`) | all | Expo 58 engines `^22.13.0 \|\| ^24.3.0 \|\| ...` |
| pnpm | `12.29.0` (`packageManager: "pnpm@12.29.0"`) | root | dev decision (OQ-6 closed); engines `node >=18`. Settings may differ from pnpm 10: Phase 1 reads pnpm 12 docs |
| expo | `~58.1.2` (SDK 58, `latest` tag) | mobile | Template `expo-template-blank-typescript@58.0.38` |
| react / react-native | `19.3.0` / `0.88.2` | mobile | From SDK 58 `bundledNativeModules.json` (npm latest react 19.3.1 / RN 0.89.0 are NOT used) |
| expo-status-bar | `~58.0.6` | mobile | template |
| expo-dev-client | `~58.0.22` | mobile | from SDK 58 `bundledNativeModules.json` (npm `latest` also 58.0.22 on 2026-12-11); install with `npx expo install expo-dev-client`; implementer records the resolved version |
| @types/react | `~19.3.0` | mobile | template |
| typescript | `~6.0.3` | root (shared) | Expo 58 template pins `~6.0.3`; `typescript-eslint@8.75.0` peer is `>=4.8.4 <6.1.0`. npm `latest` 7.0.2 is NOT used |
| fastify | `^5.12.8` | api | latest major 5; depends on `pino ^9.14.0 \|\| ^10.1.0` |
| pino-pretty | `^13.2.0` | api (dev) | dev-only pretty transport; not in the runtime image |
| pino | not a direct dependency by default | api | add only if `pino.stdTimeFunctions` cannot be reached otherwise; then pin the major already in the lockfile from Fastify's range `^9.14.0 \|\| ^10.1.0` |
| @types/node | `^24.19.5` | api | matches Node 24 |
| tsx | `^4.23.15` | api (dev) | dev runner (`tsx watch`) |
| jest | `^30.5.2` | api, mobile (dev) | dev decision; jest-expo 58 peer `jest ^29 \|\| ^30` |
| @types/jest | `^30.0.0` | api, mobile (dev) | |
| @swc/jest | `^0.2.39` | api (dev) | transform; peer `@swc/core: *`. Not `ts-jest` (peer `typescript >=4.3 <7` and type-checks during compile, slow); type safety comes from `tsc --noEmit` |
| @swc/core | `^1.16.30` | api (dev) | native binary: needs pnpm build-script approval (Phase 1 step, pnpm 12 mechanism) |
| jest-expo | `~58.0.16` | mobile (dev) | install with `npx expo install jest-expo`; peers `jest ^29 \|\| ^30`, `@react-native/jest-preset ^0.88.1`, `react-server-dom-webpack ~19.3.0` (resolve per Expo SDK 58 testing docs) |
| @testing-library/react-native | `^14.1.1` | mobile (dev) | peers `jest >=29`, `react >=19.0.0`, `react-native >=0.78`, `test-renderer ^1.0.0`: all satisfied (peer-compatible, checked 2026-12-11; OQ-10 closed). Runtime confirmation = Phase 3 render test |
| test-renderer | `^1.3.3` | mobile (dev) | peer `react ^19.0.0`: satisfied by React 19.3.0 |
| eslint | `^9.39.5` | root (dev) | dev decision (OQ-1 closed): ESLint 10 is not supported by `eslint-config-expo@58.0.4`'s plugins (`eslint-plugin-react@7.37.5`, `eslint-plugin-import@2.32.0`) |
| @eslint/js | `^9.39.5` | root (dev) | matches ESLint 9 |
| typescript-eslint | `^8.75.0` | root (dev) | peer eslint `^8.57 \|\| ^9 \|\| ^10`, TS `<6.1.0` |
| eslint-config-expo | `~58.0.4` | root (dev) | ships flat config at `eslint-config-expo/flat` |
| eslint-config-prettier | `^10.2.0` | root (dev) | disables formatting rules |
| prettier | `^3.10.2` | root (dev) | |
| globals | `^17.15.0` | root (dev) | node + jest globals |
| eas-cli | `28.2.0` (latest on npm); already installed on the dev's machine | not a dependency | CI uses `expo/expo-github-action` (`eas.json` `cli.version: ">= 28.2.0"`) |

### Conventions observed
None: empty repo, no precedent. All conventions below are set by this plan from dev decisions (OQ-5 defaults accepted by the dev on 2026-12-11).
- Package names `@liftlog/api`, `@liftlog/mobile`.
- API ESM (`"type": "module"`), `tsc` build to `dist/`, `module`/`moduleResolution` `NodeNext`; relative imports use the `.js` extension (NodeNext requirement).
- API tests: Jest + `@swc/jest` compiling to CommonJS (dev decision); no `import.meta`, no top-level `await` in API source.
- API logging: Fastify's built-in pino, configured in `src/lib/logger.ts`; `request.log` inside requests, `createLogger()` outside; no `console.log`.
- API layout: `src/app.ts` (buildApp), `src/server.ts` (start + shutdown), `src/config.ts` (env parsing), `src/lib/logger.ts`, `src/routes/health.ts` (Fastify plugin), tests next to code as `*.test.ts`.
- Mobile layout from Expo blank TypeScript template: `index.ts`, `App.tsx`, plus `src/screens/WelcomeScreen.tsx`, `src/utils/*.ts`, tests next to code (`*.test.ts` / `*.test.tsx`).
- Mobile template choice: **`blank-typescript`** rather than `default` (expo-router). Reason: the dev asked for one Welcome screen; the default template pulls ~20 extra deps (expo-router, reanimated, gesture-handler, screens, worklets...) and example tabs that would be deleted. Routing is added later in its own plan when there is more than one screen.

### Verification capabilities
Nothing exists today; each row states the command created by this plan and the phase that creates it.

| Check | Command | Status after this plan |
| --- | --- | --- |
| Build / type check | Root: `pnpm typecheck` (= `pnpm -r run typecheck`). API: `pnpm --filter @liftlog/api typecheck` (`tsc --noEmit`, covers tests too) and `pnpm --filter @liftlog/api build` (`tsc -p tsconfig.build.json`). Mobile: `pnpm --filter @liftlog/mobile typecheck` (`tsc --noEmit`), `npx expo export --platform android` in `apps/mobile`, `npx expo-doctor` | Created in Phases 1-3 |
| Lint / format | `pnpm lint` (`pnpm -r run lint`, each app `eslint .` using root `eslint.config.mjs`), `pnpm format:check` (`prettier --check .`) | Phase 1 |
| Unit | Jest 30. API: `pnpm --filter @liftlog/api test` (`jest --maxWorkers=50%`), config `apps/api/jest.config.cjs`, transform `@swc/jest` to CommonJS, `testEnvironment: node`, tests `src/routes/health.test.ts`, `src/config.test.ts`, `src/lib/logger.test.ts`, `src/app.test.ts` (error/404 handlers, request id). Mobile: `pnpm --filter @liftlog/mobile test` (`jest --maxWorkers=50%`), preset `jest-expo`, pure-logic test `src/utils/welcome.test.ts` and component test `src/screens/WelcomeScreen.test.tsx` (React Native Testing Library). CI: `test:ci` (`jest --ci --coverage`) | Phases 2, 3 |
| Integration | Not set up. Routes via `app.inject()` are unit-level route tests. Docker smoke test (`docker build` + `docker compose up` + healthcheck) is a manual integration check needing Docker and dev confirmation; `docker compose config` is a read-only render check | Phase 4 |
| E2E | Not set up (no Detox/Maestro). Mobile Welcome screen on device is checked by the dev by hand | N/A, manual |
| Coverage | Jest built-in, `coverageProvider: 'v8'`; `pnpm --filter <app> test:coverage` (`jest --coverage --maxWorkers=50%`); `coverageThreshold.global` 80% lines/branches/functions/statements in each Jest config. API `collectCoverageFrom: ['src/**/*.ts', '!src/**/*.test.ts', '!src/server.ts']` (server bootstrap covered by manual AC-3/AC-4). Mobile `collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}']` | Phases 2, 3 |

## Design

```mermaid
flowchart LR
  subgraph repo[pnpm workspace]
    root[root: package.json, pnpm-workspace.yaml, .npmrc, tsconfig.base.json, eslint.config.mjs, .prettierrc]
    api[apps/api: Fastify 5 + pino]
    mobile[apps/mobile: Expo SDK 58]
  end
  api -->|Dockerfile multi-stage| img[(GHCR public ghcr.io/ktphuc1994/liftlog-api)]
  img -->|docker compose pull/up| vps
  subgraph vps[VPS Docker]
    npm[nginx-proxy-manager TLS Let's Encrypt] -->|proxy network: liftlog-api:3000| apictr[api container]
    apictr -.->|internal network, future| pg[(postgres placeholder)]
  end
  client[Mobile app / client] -->|HTTPS| npm
  mobile -->|eas build android production .aab| play[Google Play internal track]
  gha1[api.yml paths apps/api/**] --> img
  gha2[mobile.yml workflow_dispatch] --> play
```

### API contract
| Endpoint | Request | Response | Errors | Auth |
| --- | --- | --- | --- | --- |
| `GET /health` | optional header `x-request-id` | `200` `application/json` `{ "status": "ok" }`, response JSON schema `{ type: object, properties: { status: { const: "ok" } }, required: [status] }`; header `x-request-id` | none defined | none (public, used by Docker HEALTHCHECK) |
| any unknown route | — | — | `404` `application/json` `{ "error": "Not Found", "message": "Route <METHOD> <url> not found", "statusCode": 404 }` (exact shape follows the error-body format below) | — |
| any route, unhandled error | — | — | `5xx` `{ "error": "Internal Server Error", "message": "Internal Server Error", "statusCode": 500 }` (no stack, no internal message in production); `4xx` keeps the error's own message | — |

All responses carry `x-request-id`. Error body format `{ statusCode, error, message }` matches Fastify's default shape so later validation errors stay consistent; implementer confirms against Fastify 5 docs. Mobile does not call the API in this scaffold; no client contract yet.

### API runtime
- `config.ts` reads `PORT` (default `3000`, integer 1-65535, else throws), `HOST` (default `0.0.0.0`), `LOG_LEVEL` (default `info`, one of pino levels, else throws), `NODE_ENV` (default `production`; allowed `development`, `test`, `production`, else throws). No extra env library (none decided).
- `buildApp(config)` creates `Fastify({ logger: buildLoggerOptions(config), genReqId, requestIdHeader, requestIdLogLabel: 'reqId', trustProxy: true, ... })`, registers the `onSend` hook that sets `x-request-id`, `setErrorHandler`, `setNotFoundHandler`, `routes/health.ts`, and returns the instance without listening.
- `server.ts`: async `main()`: `loadConfig()` -> `buildApp()` -> `app.listen({ port, host })` (Fastify logs the listen address) ; `process.once('SIGTERM' | 'SIGINT')` -> `app.log.info({ signal }, 'shutting down')` -> `await app.close()` -> `process.exit(0)`; listen or close failure -> `app.log.error({ err })` (or `createLogger({ component: 'startup' })` when the app was not built yet, e.g. invalid config) + `process.exit(1)`.

### API logging (`src/lib/logger.ts`, dev decision)
Fastify's built-in pino is configured, no other logger is added.
- `buildLoggerOptions(config)` (JSDoc) returns Fastify logger options:
  - `level`: `config.logLevel` (default `info`).
  - `transport`: `{ target: 'pino-pretty', options: { translateTime: 'SYS:standard', ignore: 'pid,hostname' } }` **only** when `NODE_ENV === 'development'`; otherwise none, so production writes JSON lines to stdout. `pino-pretty` is a devDependency and is never loaded in production (the runtime image is built with `--prod`).
  - `redact`: `{ paths: ['req.headers.authorization', 'req.headers.cookie', '*.password'], censor: '[REDACTED]' }`. Note: Fastify's default `req` serializer does not log headers; the redaction protects any future serializer or ad-hoc log that includes them.
  - `timestamp`: `pino.stdTimeFunctions.isoTime`. Access without a direct `pino` dependency if possible (implementer checks the Fastify 5 / pino exports); if a direct import is required, add `pino` at the major already in the lockfile from Fastify's range `^9.14.0 || ^10.1.0` and record it.
  - `base`: `{ service: 'liftlog-api', env: config.nodeEnv }` (drops pid/hostname from base; container name identifies the host).
- Request id:
  - `requestIdHeader: false` and a custom `genReqId(req)` that returns the incoming `x-request-id` (as set by nginx-proxy-manager) when it matches `^[A-Za-z0-9._:-]{1,128}$`, else `crypto.randomUUID()`. Reason: Fastify's `requestIdHeader` would accept any client value as-is; validating it prevents log injection / oversized ids. Implementer confirms `requestIdHeader`, `genReqId` and `requestIdLogLabel` semantics in the Fastify 5 docs.
  - `requestIdLogLabel: 'reqId'`.
  - `onSend` hook (or `onRequest`) sets response header `x-request-id: request.id`.
- `createLogger(bindings?)` (JSDoc): builds a standalone pino logger from the same options (level, redact, timestamp, base, dev transport) and returns `logger.child(bindings)`, for code outside a request (startup errors before the app exists, future jobs). Uses Fastify's pino (or the direct `pino` dependency per the rule above).
- Error handler (`setErrorHandler` in `buildApp`): `statusCode = error.statusCode ?? 500`; `>= 500` -> `request.log.error({ err: error }, 'request failed')`, body `{ statusCode, error: 'Internal Server Error', message: 'Internal Server Error' }` in production (in development/test the original message may be included, never the stack); `4xx` -> `request.log.info({ err: error }, ...)` (or `warn` for 401/403/429, implementer picks per status, documented in code), body with the error's message. Request id is in every log line through `reqId` and in the response header.
- Not-found handler (`setNotFoundHandler`): `404` JSON body as in the contract, logged at `info`.

### Reverse proxy and `trustProxy` (dev decision: nginx-proxy-manager)
- nginx-proxy-manager (NPM) runs in Docker on the VPS, managed outside this repo, and terminates TLS (Let's Encrypt).
- API domain (dev decision, 2026-12-11): **`liftlog-api.khucthienphuc.name.vn`**. Production base URL `https://liftlog-api.khucthienphuc.name.vn`, health at `https://liftlog-api.khucthienphuc.name.vn/health`. DNS A record -> VPS IP; NPM proxy host for that domain -> `liftlog-api:3000`, Let's Encrypt certificate, Force SSL (Dev runbook).
- The API container publishes no host port; it uses `expose: ["3000"]` and joins an external Docker network shared with NPM: `${PROXY_NETWORK:-proxy}` declared `external: true`. In NPM the proxy host forwards to `liftlog-api:3000` (container name `liftlog-api`) and sets `X-Request-Id` (`$request_id`) and `X-Forwarded-For` / `X-Forwarded-Proto` / `X-Forwarded-Host` (documented in the compose header comment and README).
- **`trustProxy: true`**. Reason: the API is reachable only from the proxy Docker network (no published port), and NPM's container IP on that network is assigned dynamically, so a fixed IP/CIDR allow-list would break on recreation unless the network subnet is pinned outside this repo. With `true`, `request.ip` is the client IP from `X-Forwarded-For`. Risk: any container on the proxy network (or a host port, if someone enables the commented `ports` mapping in production) could spoof `X-Forwarded-For`; acceptable because nothing in the scaffold makes decisions on `request.ip`. When rate limiting or IP-based logic arrives, restrict `trustProxy` to the proxy network CIDR (noted in Edge cases).

### API module format: ESM at runtime, CommonJS under Jest (dev decision)
- Production/dev: `"type": "module"`, `module`/`moduleResolution` `NodeNext`, `tsc` emits ESM to `dist/`; `tsx` runs ESM in dev.
- Jest: `@swc/jest` transform with swc `module.type: 'commonjs'` (and `jsc.parser.syntax: 'typescript'`, `jsc.target` matching Node 24). No `--experimental-vm-modules`, so Jest runs in its stable CJS mode.
- Because the same source runs as ESM and CJS, API source must not use `import.meta` (does not exist in CJS) or top-level `await` (not valid in CJS). Root ESLint config adds for `apps/api/**`:
  `no-restricted-syntax` with selectors `MetaProperty[meta.name='import']` and `Program > ExpressionStatement > AwaitExpression`, `Program > VariableDeclaration > VariableDeclarator > AwaitExpression` (top-level await forms; implementer confirms the selectors catch `for await` at top level too, or adds `Program > ForOfStatement[await=true]`), each with a message, plus a comment in the config: "API tests are compiled to CommonJS by @swc/jest; import.meta and top-level await break them." The same block adds `no-console: 'error'` for `apps/api/src/**` (use the logger).
- Relative imports use `.js` (NodeNext); Jest `moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' }` maps them to the TS source.
- Jest config file: **`apps/api/jest.config.cjs`**. Reason: with `"type": "module"` a `.js` config would be ESM; `.cjs` is always CommonJS and needs no extra loader, while `jest.config.ts` needs a TS loader (`ts-node`, a new dependency) or Node type stripping, which Jest 30 support must be confirmed for. Implementer verifies `.cjs` loading against the Jest 30 configuration docs. Type hints via `/** @type {import('jest').Config} */`.
- Mobile Jest config: `apps/mobile/jest.config.js` (mobile package is not `"type": "module"`, so `.js` is CommonJS, matching the Expo SDK 58 unit testing docs; if those docs place config in `package.json` `"jest"`, follow the docs and note it).

### Jest settings (both apps)
| Setting | API | Mobile |
| --- | --- | --- |
| preset / transform | `transform: { '^.+\\.(t\|j)sx?$': ['@swc/jest', { jsc: {...}, module: { type: 'commonjs' } }] }` | `preset: 'jest-expo'` (Babel) |
| testEnvironment | `node` | from preset |
| testMatch | `<rootDir>/src/**/*.test.ts` | `<rootDir>/src/**/*.test.{ts,tsx}` |
| moduleNameMapper | `.js` -> no extension (above) | none unless needed |
| clearMocks / restoreMocks | `true` / `true` | `true` / `true` |
| cache | default on (`cacheDirectory` default; CI caches it, see CI) | same |
| coverageProvider | `v8` | `v8` |
| coverageThreshold.global | 80 lines/branches/functions/statements | same |
| scripts | `test` = `jest --maxWorkers=50%`; `test:coverage` = `jest --coverage --maxWorkers=50%`; `test:ci` = `jest --ci --coverage` | same |

### Tooling
- One root `eslint.config.mjs` (flat config, ESLint 9, shared by both apps): global ignores (`**/dist`, `**/node_modules`, `apps/mobile/.expo`, `apps/mobile/android`, `apps/mobile/ios`, `**/coverage`); `apps/api/**` block = `@eslint/js` recommended + `typescript-eslint` recommended + `globals.node` + the `no-restricted-syntax` rule above + `no-console` for `apps/api/src/**`; `**/*.test.{ts,tsx}` and `**/jest.config.*` blocks with `globals.jest` / `globals.node` as needed; `apps/mobile/**` block = `eslint-config-expo/flat`; `eslint-config-prettier` last. ESLint 9 finds the root config when run from an app directory (lookup from cwd upward). Lint deps live in the root `package.json` so the root config resolves them under pnpm.
- Prettier config at root (`.prettierrc.json`, `.prettierignore`); `.editorconfig` consistent with it (2 spaces, LF, UTF-8, final newline); `.gitattributes` with `* text=auto eol=lf` and `binary` entries for `*.png`, `*.jpg`, `*.jpeg`, `*.gif`, `*.webp`, `*.ico`, `*.ttf`, `*.otf`, `*.jks`, `*.keystore`, `*.aab`, `*.apk` (OQ-5 accepted).
- `tsconfig.base.json` at root (strict, `noUncheckedIndexedAccess`, `isolatedModules`, `skipLibCheck`) used by `apps/api`. Mobile keeps `extends: "expo/tsconfig.base"` + `strict: true` (Expo requires its base for Metro/JSX settings).

### Docker / deploy
- Build context = repo root (needs `pnpm-lock.yaml`, `pnpm-workspace.yaml`). `docker build -f apps/api/Dockerfile -t liftlog-api .`
- Stages: `base` (`node:24-slim`, pnpm 12.29.0 activated from `packageManager` via corepack, or the method the pnpm 12 docs recommend for Docker), `build` (`pnpm install --frozen-lockfile --filter @liftlog/api...`, `pnpm --filter @liftlog/api build`, `pnpm deploy --filter @liftlog/api --prod /prod/api`), `runtime` (`node:24-slim`, copy `/prod/api`, `NODE_ENV=production`, `USER node`, `EXPOSE 3000`, `HEALTHCHECK` with `node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"` because slim images have no curl, `CMD ["node","dist/server.js"]`). Dev-only deps (Jest, swc, pino-pretty) are not in the runtime image (`--prod`). The image holds no secrets (public image): config only from env at runtime.
- `apps/api/docker-compose.yml`:
  - service `api`: `image: ${API_IMAGE:-ghcr.io/ktphuc1994/liftlog-api:latest}`, `build: { context: ../.., dockerfile: apps/api/Dockerfile }`, `container_name: liftlog-api`, `restart: unless-stopped`, `env_file: .env`, `expose: ["3000"]`, commented `# ports: ["127.0.0.1:${PORT:-3000}:3000"]  # local testing only`, `networks: [proxy, internal]`, `logging: { driver: json-file, options: { max-size: "10m", max-file: "5" } }` (rotation so the VPS disk does not fill; Docker keeps this local copy even with central logs), `labels: { logging: "loki", service: "liftlog-api" }` (Grafana Alloy selects containers by these labels, see Central logs).
  - commented `postgres` service placeholder: official `postgres` image with `# TODO pin major version in the DB plan`, `env_file: .env` (`POSTGRES_*`), named volume `pgdata:/var/lib/postgresql/data`, healthcheck `pg_isready -U $${POSTGRES_USER}`, `networks: [internal]` only (never on the proxy network), no `ports`, same `json-file` rotation; commented `depends_on: postgres: condition: service_healthy` on `api`.
  - `networks`: `proxy: { name: ${PROXY_NETWORK:-proxy}, external: true }`, `internal: { internal: true }` (implementer checks that an `internal: true` network does not block anything the API needs today; the API only needs inbound from the proxy network). Commented `volumes: pgdata:`.
  - Header comment: VPS usage (`cp .env.example .env`, create/check the NPM network, `docker compose pull && docker compose up -d`), NPM proxy host settings (domain `liftlog-api.khucthienphuc.name.vn` -> `liftlog-api:3000`, Let's Encrypt, Force SSL, `X-Request-Id`, `X-Forwarded-*`), public URL `https://liftlog-api.khucthienphuc.name.vn/health`, and the note that the `logging=loki` label is read by the Loki stack running outside this repo. The GHCR image is public, so no `docker login` is needed.

### Central logs: Grafana Loki stack outside the repo (dev decision, 2026-12-11, option A)
- Loki + Grafana Alloy + Grafana run as a separate monitoring compose project on the VPS, managed outside this repo (like nginx-proxy-manager).
- Alloy discovers containers through the Docker socket, keeps those with label `logging=loki`, and ships their stdout logs to Loki. The API needs no code change: it already writes one JSON object per line to stdout, so Loki can parse fields such as `reqId`, `level`, `msg`, `service`.
- This repo only adds the labels on the `api` service and keeps `json-file` rotation as the local copy. No Alloy config, LogQL or Loki retention is written in this plan (dev or a separate infra plan).
- Grafana is not exposed publicly except through NPM with access control, or only via SSH tunnel (Dev runbook).

### Container registry: GHCR, public (dev decision, 2026-12-11)
- Image `ghcr.io/ktphuc1994/liftlog-api` (lowercase), **public package** (the VPS pulls without a token). CI pushes with the built-in `GITHUB_TOKEN` (`permissions: packages: write`); no extra registry secret.
- Because the image is public it must not contain secrets; already the case since all config is read from env at runtime and `.dockerignore` excludes `.env` files.
- Cost: per GitHub docs (checked by the dev 2026-12-11), GHCR storage and bandwidth are currently free, and GitHub will give at least one month's notice before any change. Retention is still kept small with a cleanup job (disabled until the first real deploy, below).

### CI
- Shared setup in every check job: checkout, `pnpm/action-setup` with no `version` input so it reads `packageManager` (`pnpm@12.29.0`), `actions/setup-node` with `node-version-file: .nvmrc` and `cache: pnpm` (pnpm store cache), `actions/cache` for the Jest cache directory (key: OS + lockfile hash + Jest config hash + app; Jest cache dir set explicitly in CI via `--cacheDirectory` or a fixed path so the cache step knows it), `pnpm install --frozen-lockfile`. Implementer confirms `pnpm/action-setup` supports pnpm 12.
- `api.yml`: `on.push` (branch `main`) and `pull_request` with `paths`: `apps/api/**`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `.nvmrc`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc.json`, `.dockerignore`, `.github/workflows/api.yml`; plus `workflow_dispatch`. Jobs:
  - `check`: filtered lint, typecheck, `test:ci` (`jest --ci --coverage`), build.
  - `image` (only push to `main`; `permissions: packages: write, contents: read`): `docker/login-action` to `ghcr.io` with `GITHUB_TOKEN`, `docker/metadata-action`, `docker/build-push-action` file `apps/api/Dockerfile`, context `.`, tags `latest` + `sha`.
  - `cleanup` (**disabled**: `if: false` until the first real deploy, dev decision OQ-11; `needs: image`, `permissions: packages: write`): `actions/delete-package-versions` with `package-name: liftlog-api`, `package-type: container`, `min-versions-to-keep: 5`. Implementer checks the action's current major and its container/tag handling (untagged manifest layers of multi-arch images) in its README.
  - `deploy` (TODO placeholder, `needs: image`, `environment: production` with URL `https://liftlog-api.khucthienphuc.name.vn`, `if: false` until filled): secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`; commented SSH step running `cd <path> && docker compose pull && docker compose up -d`.
  - `smoke` (placeholder, `needs: deploy`, `if: false` until the first deploy, like `deploy`): `curl -fsS https://liftlog-api.khucthienphuc.name.vn/health` (optionally with a short retry loop while the container becomes healthy).
- `mobile.yml`: `pull_request` / `push` to `main` with `paths`: `apps/mobile/**`, the same root files, `.github/workflows/mobile.yml`; job `check` (filtered lint, typecheck, `test:ci`). `workflow_dispatch` only: `build-and-submit` job (TODO, `if: github.event_name == 'workflow_dispatch'`), `expo/expo-github-action` with `eas-version: 28.2.0` and `token: ${{ secrets.EXPO_TOKEN }}`, commented `eas build --platform android --profile production --non-interactive --wait` and `eas submit --platform android --profile production --latest` (internal track; Google Play service account JSON as secret `GOOGLE_SERVICE_ACCOUNT_JSON`, written to a temp file referenced by `eas.json` `submit.production.android.serviceAccountKeyPath`).

## Affected files
| File | Change |
| --- | --- |
| `package.json` | new: private root, `packageManager: pnpm@12.29.0`, `engines.node`, scripts `lint`, `typecheck`, `test`, `test:coverage`, `test:ci`, `build`, `format`, `format:check`; lint/format/TS devDeps; pnpm build-script approvals in the form pnpm 12 requires |
| `pnpm-workspace.yaml` | new: `packages: ["apps/*"]` (plus pnpm 12 settings if the docs move them here) |
| `.npmrc` | new only if needed: pnpm settings; `node-linker=hoisted` only if the Expo SDK 58 monorepo docs require it (Phase 1 step) |
| `.nvmrc` | new: `24` |
| `tsconfig.base.json` | new |
| `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, `.gitattributes` | new |
| `.gitignore` | new: node_modules, dist, coverage, .env*, !.env.example, Expo (`.expo/`, `android/`, `ios/`, `*.jks`, `*.keystore`, `google-services*.json`, service account JSON), OS/IDE files |
| `.dockerignore` | new (root, build context) |
| `README.md` | update: overview, layout, prerequisites (incl. pnpm 12.29.0), commands, VPS/NPM notes, production API URL `https://liftlog-api.khucthienphuc.name.vn` (health `/health`), dev client vs Expo Go |
| `apps/api/package.json`, `tsconfig.json`, `tsconfig.build.json`, `jest.config.cjs` | new |
| `apps/api/src/app.ts`, `src/server.ts`, `src/config.ts`, `src/lib/logger.ts`, `src/routes/health.ts` | new |
| `apps/api/src/routes/health.test.ts`, `src/config.test.ts`, `src/lib/logger.test.ts`, `src/app.test.ts` | new |
| `apps/api/.env.example` | new: `PORT=3000`, `HOST=0.0.0.0`, `LOG_LEVEL=info`, `NODE_ENV=production`, commented `PROXY_NETWORK=proxy`, commented `# DATABASE_URL=postgres://...`, `# POSTGRES_USER=`, `# POSTGRES_PASSWORD=`, `# POSTGRES_DB=` (placeholders, no real values) |
| `apps/api/Dockerfile`, `apps/api/docker-compose.yml` | new |
| `apps/mobile/**` (template: `package.json`, `app.json`, `index.ts`, `App.tsx`, `tsconfig.json`, `assets/`) | new from `create-expo-app` blank-typescript SDK 58, then edited |
| `apps/mobile/src/screens/WelcomeScreen.tsx`, `src/screens/WelcomeScreen.test.tsx`, `src/utils/welcome.ts`, `src/utils/welcome.test.ts`, `jest.config.js`, `eas.json` | new |
| `apps/mobile/package.json` | `expo-dev-client` dependency (via `npx expo install`), dev-client / Expo Go start scripts |
| `apps/mobile/.env.example` | new: `EXPO_PUBLIC_API_URL=http://localhost:3000` with comments (Android emulator `http://10.0.2.2:3000`, production `https://liftlog-api.khucthienphuc.name.vn`); not read by any code yet |
| `pnpm-lock.yaml` | generated by `pnpm install` |
| `.github/workflows/api.yml`, `.github/workflows/mobile.yml` | new |
| `CLAUDE.md` | new (Phase 6) |

## Implementation steps

### Phase 1 — Workspace root
**Status:** Done
**Verified:** 2026-12-11 2afe49b8a483f1b2356efce3b1740ae09af31667f9f96b093b5e95b460245626 exclude=docs/plans/2026-12-11-monorepo-scaffold.md
- [x] Precondition (dev action, see Dev runbook): local pnpm is 12.29.0 (`pnpm --version`). If it is not, stop and report; the agent does not change machine-level tools.
- [x] Read the Expo SDK 58 "Work with monorepos" docs (docs.expo.dev/guides/monorepos for SDK 58) and the **pnpm 12 docs** (do not assume pnpm 10 settings carry over). Record in this plan: (a) pnpm 12 default `node-linker` and whether Expo SDK 58 needs `node-linker=hoisted`; (b) how pnpm 12 approves dependency build scripts (successor of pnpm 10 `onlyBuiltDependencies`, e.g. `allowBuilds` / `pnpm approve-builds`) for `@swc/core`, `esbuild` (via tsx) and any other package that warns; (c) any setting renamed or moved (e.g. from `.npmrc` to `pnpm-workspace.yaml`) since pnpm 10; (d) what the Expo SDK 58 unit testing docs say about `jest-expo` under pnpm. Write config accordingly.
- [x] Root `package.json`: `"private": true`, `"name": "liftlog"`, `"packageManager": "pnpm@12.29.0"`, `"engines": { "node": ">=24 <25" }`, scripts: `lint` = `pnpm -r run lint`, `typecheck` = `pnpm -r run typecheck`, `test` = `pnpm -r run test`, `test:coverage` = `pnpm -r run test:coverage`, `test:ci` = `pnpm -r run test:ci`, `build` = `pnpm -r run build`, `format` = `prettier --write .`, `format:check` = `prettier --check .`.
- [x] Root devDeps (versions from Context): `typescript@~6.0.3`, `eslint@^9.39.5`, `@eslint/js@^9.39.5`, `typescript-eslint@^8.75.0`, `eslint-config-expo@~58.0.4`, `eslint-config-prettier@^10.2.0`, `prettier@^3.10.2`, `globals@^17.15.0`.
- [x] Build-script approvals: when `pnpm install` (here or in Phases 2-3) reports blocked build scripts, approve only the packages that need them using the pnpm 12 mechanism found above, and list them in the phase report.
- [x] `pnpm-workspace.yaml`, `.nvmrc` (`24`), `tsconfig.base.json` (target `ES2023` or later supported by TS 6 and Node 24, `strict`, `noUncheckedIndexedAccess`, `isolatedModules`, `skipLibCheck`, `forceConsistentCasingInFileNames`; check TS 6.0 release notes for removed/deprecated options and changed defaults, e.g. set `types` explicitly per app).
- [x] `eslint.config.mjs` as in Design, including the `apps/api/**` `no-restricted-syntax` rule with its "why" comment and `no-console` for `apps/api/src/**` (blocks only match files once Phases 2-3 add them). `.prettierrc.json` (`singleQuote: true`, `trailingComma: "all"`, `printWidth: 100`), `.prettierignore` (lockfile, dist, coverage, `.expo`, `android`, `ios`).
- [x] `.editorconfig`, `.gitattributes` (Tooling), `.gitignore` (see Affected files).
- [x] `README.md`: project summary ("Lift Log", Android app to record weight per gym machine), layout, prerequisites (Node 24, pnpm 12.29.0 via corepack or global install), root commands, production API URL `https://liftlog-api.khucthienphuc.name.vn` (health `/health`), links to `CLAUDE.md` and `docs/`. (Phase 3 adds the dev client vs Expo Go notes.)
- [x] Create `docs/adr/.gitkeep` so the ADR folder exists.
- [x] **Verify:** `pnpm --version` = `12.29.0`; `pnpm install` exits 0 and writes `pnpm-lock.yaml`; `pnpm format:check` exits 0; `npx eslint --print-config package.json` loads the config without error.
**Implementation notes (2026-12-11):**
- Doc findings (pnpm docs pnpm.io/settings, /settings/build, /settings/node-modules; Expo docs.expo.dev/guides/monorepos, /develop/unit-testing):
  - (a) pnpm 12 default `nodeLinker` = `isolated`. Expo monorepo guide: "From SDK 54, Expo supports isolated dependencies and isolated installations"; for pnpm isolated is the default; `nodeLinker: hoisted` in `pnpm-workspace.yaml` is only a fallback when a library breaks. The monorepo page does not mention SDK 58 specifically (latest SDK notes are 52-55), so no SDK-58 contradiction was found. Decision: keep `isolated`, no `.npmrc`, no `node-linker=hoisted`. Metro: Expo auto-configures monorepos; use `expo/metro-config`, do not set `watchFolders`/`resolver.nodeModulesPath`/`extraNodeModules`/`disableHierarchicalLookup`.
  - (b) Build scripts: `allowBuilds` map in `pnpm-workspace.yaml` (`esbuild: true`, `pkg: false`; version ranges allowed). `onlyBuiltDependencies`, `neverBuiltDependencies`, `ignoredBuiltDependencies`, `onlyBuiltDependenciesFile`, `ignoreDepScripts` were removed in pnpm v11 (migration: `pnpx codemod run pnpm-v10-to-v11`). `strictDepBuilds` defaults to `true`, so install exits non-zero when a dependency has an unreviewed build script; `pnpm approve-builds` writes entries to `allowBuilds`; `dangerouslyAllowAllBuilds` exists, not used. Root install had no blocked builds, so `allowBuilds` is not written yet; Phases 2-3 add `@swc/core`, `esbuild` and others as the install reports them.
  - (c) Renames/moves since pnpm 10: settings (all except auth/registry/TLS/proxy) live in `pnpm-workspace.yaml` (or global `config.yaml`), `.npmrc` is only for auth/registry/TLS/proxy; `nodeLinker`, `hoistPattern`, `publicHoistPattern`, `shamefullyHoist` are `pnpm-workspace.yaml` only; build-approval keys renamed to `allowBuilds` (above). The default store is now `...\store\v11` (seen at install). `pnpm deploy` flags are for Phase 4 to check.
  - (d) Expo unit testing docs: `npx expo install jest-expo jest @types/jest`; `jest` key / config with `preset: "jest-expo"`; add `"jest"` to tsconfig `types`; for pnpm the `transformIgnorePatterns` regex needs `.pnpm` in it (docs give a pnpm variant); SDK 58 jest-expo requires Jest 30; Expo Router tests need RNTL >= 14. The page does not mention the `@react-native/jest-preset` / `react-server-dom-webpack` peers: Phase 3 resolves them from install warnings.
- Files: `package.json`, `pnpm-workspace.yaml` (only `packages`), `.nvmrc`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, `.gitattributes`, `.gitignore`, `README.md`, `docs/adr/.gitkeep`, `pnpm-lock.yaml`.
- Divergences: (1) `.prettierignore` also lists `docs/plans` (plan files are not Prettier-formatted, so `format:check` failed); (2) `eslint.config.mjs`: `eslint-config-expo/flat.js` entries that carry global `files` globs (`**/*.ts`, ...) are re-scoped by prefixing `apps/mobile/` so they do not leak into `apps/api`; the API block additionally lists `Program > ForOfStatement[await=true]`. (3) `tsconfig.base.json` has no `module`/`moduleResolution`/`types`/`include` (set per app, TS 6 `types` default is empty).
- Verified: `pnpm --version` 12.29.0; `pnpm install` exit 0 (294 packages, lockfile written, no blocked builds); `pnpm format:check` exit 0; `npx eslint --print-config` loads for `apps/api/src/x.ts` (api rules present, no expo/react rules) and `apps/mobile/App.tsx` (expo rules present, no api rules); `npx eslint .` exit 0. `npx eslint --print-config package.json` prints `undefined` (no config block matches JSON, expected, no error).

**Done when:** root install works with pnpm 12.29.0 and the shared configs load with no app yet.

### Phase 2 — API scaffold (`apps/api`)
**Status:** Done
**Verified:** 2026-12-11 52343d6acd3f8759c6dc19de24924bd8e6d3c33d962d9b7097709aabea35f97d exclude=docs/plans/2026-12-11-monorepo-scaffold.md (AC-4 real Ctrl+C: N/A (manual, dev-confirmed 2026-12-11: "Yes, clean shutdown"))
- [x] `apps/api/package.json`: name `@liftlog/api`, `"private": true`, `"type": "module"`, `engines.node` `>=24 <25`; deps `fastify@^5.12.8` (and `pino` only under the rule in Design); devDeps `@types/node@^24.19.5`, `tsx@^4.23.15`, `pino-pretty@^13.2.0`, `jest@^30.5.2`, `@types/jest@^30.0.0`, `@swc/jest@^0.2.39`, `@swc/core@^1.16.30` (TypeScript and ESLint come from root). Scripts: `dev` = `tsx watch src/server.ts` with `NODE_ENV=development` (set via `.env` loading or a cross-platform way that needs no new dependency, e.g. Node 24 `--env-file-if-exists=.env` through tsx; implementer confirms the flag works with tsx 4.23 and states the choice), `build` = `tsc -p tsconfig.build.json`, `start` = `node dist/server.js`, `typecheck` = `tsc --noEmit`, `lint` = `eslint .`, `test` = `jest --maxWorkers=50%`, `test:coverage` = `jest --coverage --maxWorkers=50%`, `test:ci` = `jest --ci --coverage`.
- [x] `tsconfig.json` extends `../../tsconfig.base.json` (`module`/`moduleResolution` `NodeNext`, `types: ["node", "jest"]`), includes `src`; `tsconfig.build.json` (`outDir: dist`, `rootDir: src`, `types: ["node"]`) excludes `**/*.test.ts`.
- [x] `jest.config.cjs` per Design (swc transform to CommonJS, `testEnvironment: 'node'`, `testMatch`, `.js` `moduleNameMapper`, `clearMocks`/`restoreMocks`, `coverageProvider: 'v8'`, `collectCoverageFrom`, `coverageThreshold.global` 80). Confirm `.cjs` config loading in the Jest 30 docs.
- [x] `src/config.ts`: `loadConfig(env = process.env)` returns `{ port, host, logLevel, nodeEnv }` with defaults and validation (Design). JSDoc on export.
- [x] `src/lib/logger.ts`: `buildLoggerOptions(config)`, `genReqId`, `createLogger(bindings?)` as in Design (API logging). JSDoc on each export; "why" comments for the dev-only transport, the request-id validation and the redaction paths.
- [x] `src/routes/health.ts`: Fastify plugin registering `GET /health` with response schema; returns `{ status: 'ok' }`.
- [x] `src/app.ts`: `buildApp(config)` (Design): logger options, `genReqId`, `requestIdHeader: false`, `requestIdLogLabel: 'reqId'`, `trustProxy: true` (with a comment giving the reason), `x-request-id` response header hook, `setErrorHandler`, `setNotFoundHandler`, health route. JSDoc. Relative imports with `.js`.
- [x] `src/server.ts`: async `main()` with start + graceful shutdown, all output through `app.log` / `createLogger` (Design); no top-level `await`, no `import.meta`, no `console`.
- [x] Tests:
  - `src/routes/health.test.ts`: inject `GET /health` -> 200, JSON body `{ status: 'ok' }`, `content-type` starts with `application/json`; `app.close()` in `afterEach`.
  - `src/config.test.ts`: defaults; valid overrides; invalid `PORT` (non-number, 0, 70000) throws; invalid `LOG_LEVEL` throws; invalid `NODE_ENV` throws.
  - `src/lib/logger.test.ts`: `level` follows `LOG_LEVEL` (and defaults to `info`); redact paths contain `req.headers.authorization`, `req.headers.cookie`, `*.password`; `transport` (pino-pretty) present only when `nodeEnv === 'development'`; `base` has `service: 'liftlog-api'` and `env`; `genReqId` returns a valid incoming `x-request-id`, and a UUID for a missing, too long or invalid-character header; `createLogger({ component: 'x' })` returns a logger whose bindings include `component` (in tests, avoid the pretty transport; use `nodeEnv: 'test'`).
  - `src/app.test.ts`: with a test-only route registered on a `buildApp({ ..., nodeEnv: 'production' })` instance that throws: response 500, JSON body has `statusCode`, `error`, `message` and **no** `stack`, message is generic; error with `statusCode: 400` -> 400 with its message; request with `x-request-id: abc-123` -> response header `x-request-id: abc-123`; no header -> UUID-format header; `GET /does-not-exist` -> 404 JSON. Optionally capture log output (pino destination stream or spy on `request.log`) to assert 5xx is logged at `error` with `reqId`.
- [x] `apps/api/.env.example` (see Affected files: `PORT`, `HOST`, `LOG_LEVEL`, `NODE_ENV`, commented `PROXY_NETWORK`, commented `DATABASE_URL` / `POSTGRES_*`).
- [x] **Verify:** `pnpm install`; `pnpm --filter @liftlog/api lint`; AC-8 probe: temporarily add `console.log(import.meta.url)` to a scratch `.ts` file under `apps/api/src`, confirm lint fails with the `no-restricted-syntax` and `no-console` messages, then delete the file (not committed); `pnpm --filter @liftlog/api typecheck`; `pnpm --filter @liftlog/api test`; `pnpm --filter @liftlog/api test:coverage` (>= 80% each metric); `pnpm --filter @liftlog/api test:ci`; `pnpm --filter @liftlog/api build`; then boot `pnpm --filter @liftlog/api start` (after build, `NODE_ENV=production`) and `curl -i http://localhost:3000/health` -> 200 `{"status":"ok"}` with `x-request-id`; `curl -i -H "x-request-id: abc-123" http://localhost:3000/health` -> header echoed, log line is JSON with `reqId":"abc-123"`, `service":"liftlog-api"`, ISO `time`; `curl -i http://localhost:3000/nope` -> 404 JSON; stop with Ctrl+C -> shutdown logged, exit 0 (AC-3, AC-4, AC-9, AC-10). Also `pnpm --filter @liftlog/api dev` once to see pretty output in development. Stop only the processes you started.
**Implementation notes (2026-12-11):**
- Versions resolved: fastify 5.12.8, pino 10.4.0 (added as direct dependency `^10.4.0`: Fastify does not re-export pino, needed for `stdTimeFunctions.isoTime` and `createLogger`), pino-pretty 13.2.0, jest 30.5.2, @types/jest 30.0.0, @swc/jest 0.2.39, @swc/core 1.16.30, tsx 4.23.15, @types/node 24.19.5.
- Build approvals in `pnpm-workspace.yaml` `allowBuilds`: `@swc/core: true`, `esbuild: true` (tsx), `@parcel/watcher: false` (optional Jest watch-mode dependency, not needed). pnpm 12 also wrote `minimumReleaseAgeExclude: ['@types/node@24.19.5']` itself (the version was newer than the release-age policy).
- Divergences: (1) `requestIdLogLabel: 'reqId'` NOT set: deprecated in Fastify 5.12.8 (moved to `logController`) and `reqId` is already the default label; confirmed by a log-output test. (2) `dev` script: Windows cmd does not support `NODE_ENV=development cmd`, so `dev` = `tsx watch --env-file-if-exists=.env --env-file=.env.development src/server.ts`, with a tracked `apps/api/.env.development` (only `NODE_ENV=development`, loaded last so it wins over `.env`); root `.gitignore` got `!.env.development`. (3) `jest.config.cjs` has `transformIgnorePatterns` so swc compiles the ESM-only `cookie@2` (used by Fastify's `inject()` helper light-my-request); the plan anticipated this in Phase 6 item 7. (4) `createLogger(bindings?, config?)` takes an optional config and falls back to defaults when the env is invalid (needed to report invalid config at startup). (5) `config.ts` exports `DEFAULT_CONFIG`, `LOG_LEVELS`, `NODE_ENVS` and types. (6) The `onSend` hook sets `x-request-id` (covers 404 and error responses).
- Verified: root/api `pnpm lint` exit 0; AC-8 probe (scratch file with `console.log(import.meta.url)` and top-level await) failed lint with `no-console` and both `no-restricted-syntax` messages, file deleted; `typecheck` exit 0; `test` 36 passed (4 suites); `test:coverage` stmts 100 / branches 95.74 / funcs 100 / lines 100 (threshold 80); `test:ci` pass; `build` exit 0 (`dist/` gitignored); `node dist/server.js` with `NODE_ENV=production`: `/health` 200 `{"status":"ok"}` + `x-request-id` UUID, `x-request-id: abc-123` echoed and logged as `"reqId":"abc-123"` with `service`, `env` and ISO `time`, `/nope` 404 JSON; `pnpm dev` shows pretty output with `service`/`env`; invalid `PORT` logs via startup logger and exits 1.
- Shutdown (AC-4) caveat: a real Ctrl+C could not be delivered on this Windows harness (console control events were ignored by the child). Verified instead by emitting `SIGINT` and `SIGTERM` into the real built `server.js` through a preload script: logs `"signal":"SIGINT"|"SIGTERM","msg":"shutting down"` and exits 0. Dev should confirm once with a real Ctrl+C.

**Done when:** AC-3, AC-4, AC-8, AC-9 and AC-10 hold and all API checks pass.

### Phase 3 — Mobile scaffold (`apps/mobile`)
**Status:** Done
**Verified:** 2026-12-11 b2f900c5c1fd16a08045b141bd3ea233c0b149f1aacd315ba8a347710e59d45a exclude=docs/plans/2026-12-11-monorepo-scaffold.md (Welcome screen on device: N/A (manual, dev-confirmed 2026-12-11: "Yes, it shows"))
- [x] From repo root: `npx create-expo-app@latest apps/mobile --template blank-typescript@sdk-58 --no-install` (check `--help` of the resolved create-expo-app for the exact flag names before running). Confirm the generated `package.json` has `expo ~58.1.2`, `react 19.3.0`, `react-native 0.88.2`, `typescript ~6.0.3`. Merge the template `gitignore` entries into root `.gitignore`; do not keep a duplicate unless the template requires it.
- [x] Remove `typescript` from `apps/mobile` devDeps only if the root copy (`~6.0.3`) satisfies Expo tooling; otherwise keep the same range in both (state which in the report).
- [x] `npx expo install expo-dev-client` (expected `~58.0.22` from SDK 58 `bundledNativeModules.json`); record the resolved version in the report. Then read the Expo SDK 58 development-builds docs and set the start scripts accordingly: a dev-client script (e.g. `start:dev-client` = `expo start --dev-client`, or `start` itself if SDK 58 defaults to the dev client once `expo-dev-client` is installed) and, if the docs allow, a separate Expo Go script (e.g. `start:go` = `expo start --go`). State which flags the docs confirm.
- [x] `apps/mobile/package.json`: name `@liftlog/mobile`, `"private": true`; scripts keep `start`, `android`, `ios`, `web` (OQ-5 accepted) plus the dev-client / Expo Go scripts above; add `typecheck` = `tsc --noEmit`, `lint` = `eslint .`, `test` = `jest --maxWorkers=50%`, `test:coverage` = `jest --coverage --maxWorkers=50%`, `test:ci` = `jest --ci --coverage`.
- [x] Test deps, following the Expo SDK 58 unit testing docs: `npx expo install jest-expo` (expected `~58.0.16`), then `jest@^30.5.2` and `@types/jest@^30.0.0` as devDeps; resolve the `jest-expo` peers `@react-native/jest-preset ^0.88.1` (and `react-server-dom-webpack ~19.3.0` if the docs or install warnings require it) the way the docs say. Install `@testing-library/react-native@^14.1.1` and `test-renderer@^1.3.3` (peer-compatible with React 19.3.0 / RN 0.88.2 / Jest 30, checked 2026-12-11). If the render test fails at runtime because of these libraries, stop and report with the output; do not downgrade or swap versions on your own (the dev picks a compatible version).
- [x] Run `pnpm install` at root. Follow the SDK 58 monorepo docs for Metro (SDK 52+ auto-configures monorepos; add `metro.config.js` only if the docs require it for SDK 58).
- [x] `app.json`: `expo.name` `Lift Log`, `slug` `liftlog`, `android.package` `com.khucthienphuc.liftlog`, keep template icon/adaptive icon assets, `version` `1.0.0`. Do not add `owner` or `extra.eas.projectId` and never invent a projectId: the dev's `eas init` writes them (Dev runbook). Keep `app.json` (static JSON) so `eas init` can edit it in place.
- [x] `src/utils/welcome.ts`: `getWelcomeMessage(appName: string): string` (trims; empty name falls back to `"Lift Log"`), JSDoc. `src/utils/welcome.test.ts`: normal name, whitespace trimmed, empty/whitespace-only fallback.
- [x] `src/screens/WelcomeScreen.tsx`: centered title from `getWelcomeMessage('Lift Log')` and a short subtitle; `StatusBar` from `expo-status-bar`; `StyleSheet`. `App.tsx` renders `WelcomeScreen`. `src/screens/WelcomeScreen.test.tsx`: renders with RNTL, finds the "Lift Log" title and subtitle text.
- [x] `jest.config.js` per Design (`preset: 'jest-expo'`, `testMatch`, `clearMocks`/`restoreMocks`, `coverageProvider: 'v8'`, `collectCoverageFrom`, `coverageThreshold.global` 80; `transformIgnorePatterns` from the Expo docs if the preset needs extending). `tsconfig.json` adds `types: ["jest"]` if needed for test files.
- [x] `apps/mobile/.env.example` (see Affected files): `EXPO_PUBLIC_API_URL` placeholder only; no code reads it, no API call is wired, the Welcome screen stays static. Ensure root `.gitignore` covers `apps/mobile/.env` and `.env.local` (keep `!.env.example`).
- [x] `eas.json`: `cli: { version: ">= 28.2.0", appVersionSource: "remote" }`; `build.development`: `developmentClient: true`, `distribution: internal`, `android.buildType: apk`; `build.preview`: `distribution: internal`, `android.buildType: apk`; `build.production`: `android.buildType: app-bundle`, `autoIncrement: true`; `submit.production.android`: `track: internal`, `serviceAccountKeyPath` placeholder path (file gitignored).
- [x] **Verify:** `pnpm --filter @liftlog/mobile lint`; `pnpm --filter @liftlog/mobile typecheck`; `pnpm --filter @liftlog/mobile test`; `pnpm --filter @liftlog/mobile test:coverage` (>= 80% each metric); `pnpm --filter @liftlog/mobile test:ci`; in `apps/mobile`: `npx expo-doctor` (no failed checks), `npx expo export --platform android --output-dir dist` (succeeds; output gitignored); `npx expo config --type public` shows name, slug, package; `eas.json` `build.development` matches AC-12 (manual read; `expo-doctor` also flags a dev-client version mismatch). Manual: dev runs the Expo Go script (or the dev-client script with the installed dev client build from the Dev runbook) and opens the app -> Welcome screen visible (BLOCKED until the dev confirms; then N/A (manual, dev-confirmed)).
**Implementation notes (2026-12-11):**
- Template: `npx create-expo-app@latest apps/mobile --template blank-typescript@sdk-58 --no-install --no-agents-md` (flags checked with `--help`; `--no-agents-md` skips AGENTS.md/.claude files). No nested git repo, no lockfile created. Removed the template `LICENSE` and `.gitignore` (entries merged into root `.gitignore`: `.kotlin/`, `.metro-health-check*`, `*.pem`).
- Resolved: expo 58.1.2, react 19.3.0, react-native 0.88.2, expo-status-bar 58.0.6, expo-dev-client 58.0.22, jest-expo 58.0.16, jest 30.5.2, @types/jest 30.0.0, @testing-library/react-native 14.1.1, test-renderer 1.3.3, @types/react 19.3.3, typescript 6.0.3 (root only; removed from mobile devDeps, `tsc`, ESLint and Expo tooling work from the root copy; expo-doctor 20/20).
- `npx expo install jest-expo jest @types/jest -- --save-dev` pinned `jest ~30.5.2` and `@types/jest 30.0.0` (Expo's SDK 58 ranges) instead of the plan's `^30.5.2` / `^30.0.0`. `@react-native/jest-preset` and `react-server-dom-webpack` needed no manual install (tests run; no peer warnings from pnpm). No new build-script approvals (`allowBuilds` unchanged; install reported none). No `metro.config.js` (Expo auto-configures monorepos).
- Start scripts: `start:dev-client` = `expo start --dev-client`, `start:go` = `expo start --go`; both flags confirmed by `npx expo start --help` of SDK 58 (the web docs page for development builds does not list them). `start` stays plain `expo start`.
- `jest.config.js` uses the pnpm `transformIgnorePatterns` from the Expo docs; `tsconfig.json` adds `types: ["jest"]`. RNTL 14 `render` is async (awaited in the test); the render test passes at runtime.
- `eas.json` as planned; `serviceAccountKeyPath` is `./google-service-account.json` (already covered by the root `*service-account*.json` ignore).
- README: added "Mobile: dev client vs Expo Go" section.
- Verified: mobile lint 0; typecheck 0; test 5 passed (2 suites); test:coverage 100/100/100/100; test:ci pass; `npx expo-doctor` 20/20 passed; `npx expo export --platform android --output-dir dist` exit 0 (597 modules, `dist/` gitignored); `npx expo config --type public` shows name `Lift Log`, slug `liftlog`, package `com.khucthienphuc.liftlog`, sdkVersion 58.0.0; AC-12: `eas.json` `build.development` has `developmentClient: true`, `distribution: internal`, `android.buildType: apk`, `expo-dev-client@58.0.22`; root `pnpm lint`, `pnpm typecheck`, `pnpm test` (api 36 + mobile 5), `pnpm format:check`, `pnpm install --frozen-lockfile` all exit 0.
- Manual Welcome screen check on device/emulator: BLOCKED until the dev confirms.

**Done when:** AC-5 and AC-12 hold and root `pnpm lint && pnpm typecheck && pnpm test` pass for both apps (AC-2).

### Phase 4 — Docker for the API
**Status:** Done
**Verified:** 2026-12-11 cbb2ac9638cf0c98f05a6f003b9ad79f769a860785ec5e24edb055ecf9dac24d exclude=docs/plans/2026-12-11-monorepo-scaffold.md
- [x] Root `.dockerignore`: `**/node_modules`, `**/dist`, `**/coverage`, `.git`, `.github`, `apps/mobile`, `docs`, `**/.env`, `**/.env.*` except `!**/.env.example`, IDE/OS files.
- [x] `apps/api/Dockerfile` as in Design. Check pnpm 12 docs for `pnpm deploy` requirements (pnpm 10 needed `inject-workspace-packages=true` or `--legacy`; confirm the pnpm 12 behaviour) and for activating pnpm 12.29.0 in a Node 24 image; pick the documented option and note it. Use the build cache mount for the pnpm store if it works with the local Docker.
- [x] `apps/api/docker-compose.yml` as in Design: `api` with `expose`, commented `ports` for local testing, external `${PROXY_NETWORK:-proxy}` network + `internal` network, `json-file` rotation (`max-size: 10m`, `max-file: "5"`), labels `logging: "loki"` and `service: "liftlog-api"`, commented `postgres` placeholder (internal network only), header comment with VPS + NPM instructions, the domain `liftlog-api.khucthienphuc.name.vn` and the Loki label note.
- [x] **Verify:**
  - Read-only (no confirmation needed): in `apps/api` with a local `.env` copied from `.env.example`, `docker compose config` -> `api` has no `ports`, has `expose: 3000`, networks `proxy` (external) and `internal`, `logging.driver: json-file` with `max-size: 10m`, `max-file: "5"`, labels `logging: loki` and `service: liftlog-api` (AC-11).
  - Needs dev confirmation before each command: `docker build -f apps/api/Dockerfile -t liftlog-api:local .` from repo root; `docker run --rm liftlog-api:local whoami` -> `node`; `docker run --rm liftlog-api:local ls node_modules` shows no `pino-pretty`/`jest`; for the compose run, the external network must exist (`docker network create proxy` — state-changing, dev confirmation) and the commented `ports` line is enabled locally only (not committed), then `API_IMAGE=liftlog-api:local docker compose up -d`, `docker compose ps` shows `healthy` within the healthcheck window, `curl -i http://localhost:3000/health` -> 200, `docker compose logs api` shows JSON lines, `docker compose down`. Without confirmation these checks are BLOCKED.
**Implementation notes (2026-12-11):**
- pnpm 12 docs (pnpm.io/docker, pnpm.io/cli/deploy): (a) pnpm is a native binary; the docs' way into a Node image is `COPY --from=ghcr.io/pnpm/pnpm:12.29.0 /opt/pnpm /opt/pnpm` plus symlinks, not corepack (tag `12.29.0` exists, checked with `docker manifest inspect`, read-only). (b) Since pnpm 12.2.0 `pnpm deploy` needs neither `injectWorkspacePackages` nor `--legacy`; it builds a deploy lockfile; `--prod` skips devDependencies; `packageManager` is not copied into the deployed package.json. (c) Deploy copies files by `pnpm pack` rules, so the gitignored `dist/` is copied from the build stage directly.
- Simulated the build steps outside Docker in a scratch dir without `apps/mobile` (as in the image context): `pnpm install --frozen-lockfile --filter . --filter "@liftlog/api..."`, `build`, `deploy --prod` all worked; the deployed `node_modules` holds only fastify and pino (no pino-pretty/jest/swc) and `node dist/server.js` served `/health`. Scratch dir deleted.
- Build cache mount `id=pnpm` at `/var/cache/pnpm` (pnpm docs); exercised by the verifier's real build (2026-12-11).
- `apps/api/.env.example` already had the commented `PROXY_NETWORK`, `DATABASE_URL`, `POSTGRES_*` entries from Phase 2: no change. README got an "API: Docker and VPS deploy" section.
- `docker compose config` (with a temporary `.env` copied from `.env.example`, deleted afterwards): PASS for AC-11 (no `ports`, `expose: 3000`, networks `proxy` external + `internal`, `json-file` 10m x 5, labels `logging: loki`, `service: liftlog-api`).
- Docker checks (dev-confirmed 2026-12-11 "Yes, run Docker"): verifier ran `docker build` (239 MB, user node, prod deps only), `docker compose up` (healthy), `/health` 200, JSON logs, then cleaned up — all PASS (AC-6, AC-11). Cold build ~10 min; Phase 5 should use a GHA build cache and check the pnpm image tag matches `packageManager`.
**Done when:** AC-6 and AC-11 hold.

### Phase 5 — GitHub Actions placeholders
**Status:** Done
**Verified:** 2026-12-11 c6cea154550beead5ac4643070b7914c651152b11627b8af4825f46fb9791747 exclude=docs/plans/2026-12-11-monorepo-scaffold.md; runs https://github.com/ktphuc1994/liftlog-gym-weight-tracker/actions/runs/48760678420 (api), https://github.com/ktphuc1994/liftlog-gym-weight-tracker/actions/runs/48760678362 (mobile); AC-7 single-app trigger not observed (both ran on shared-file PR), verified by review+parse only
**Note:** committed before review (890c995, dev decision 2026-12-11) so the workflows could run on GitHub; verified from the PR #1 CI runs.
- [x] `.github/workflows/api.yml` as in Design: `check`, `image` (GHCR `ghcr.io/ktphuc1994/liftlog-api`), `cleanup` (`actions/delete-package-versions`, keep last 5, `if: false` until the first real deploy), `deploy` TODO with `if: false`, `smoke` placeholder (`curl -fsS https://liftlog-api.khucthienphuc.name.vn/health`) with `if: false` until the first deploy. Include pnpm store cache and Jest cache steps; `pnpm/action-setup` reads `packageManager`.
- [x] `.github/workflows/mobile.yml` as in Design (check on paths with pnpm store + Jest cache; `workflow_dispatch` build/submit TODO).
- [x] Use only actions pinned to a major version; the implementer checks the current major of each action (`actions/checkout`, `actions/setup-node`, `actions/cache`, `pnpm/action-setup`, `docker/*`, `actions/delete-package-versions`, `expo/expo-github-action`) at implementation time, confirms pnpm 12 support in `pnpm/action-setup`, and records them.
- [x] Comment block at the top of each workflow listing required secrets: api: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` (GHCR push and cleanup use `GITHUB_TOKEN`; the package is public, the VPS needs no registry token); mobile: `EXPO_TOKEN`, `GOOGLE_SERVICE_ACCOUNT_JSON`. In `api.yml` also a comment: GHCR storage and bandwidth are free today per GitHub docs, with at least one month's notice before any change; cleanup keeps retention small once enabled.
- [x] **Verify:** no YAML/workflow linter is part of the project (adding one is out of scope), so syntax and path filters are a manual review against AC-7; real run only after the dev pushes a branch: `gh run list --workflow api.yml` / `mobile.yml` show the expected trigger behaviour (BLOCKED until the dev pushes; then PASS/FAIL from the run).
**Implementation notes (2026-12-11):**
- Action majors (verified with `git ls-remote --tags`, latest `vN` tag): `actions/checkout@v6` (v7 also exists), `pnpm/action-setup@v6` (README: latest major supports pnpm 12, reads `packageManager` when `version` is omitted), `actions/setup-node@v6`, `actions/cache@v5`, `docker/setup-buildx-action@v4`, `docker/login-action@v4`, `docker/metadata-action@v6`, `docker/build-push-action@v7`, `actions/delete-package-versions@v5` (`package-type: container`), `expo/expo-github-action@v9` (`packager: npm` because the default is yarn). `checkout@v7`, `setup-node@v7` and `cache@v6` exist but were not adopted: their release notes were not read; v6/v6/v5 are the majors the actions' own docs show.
- Deviation 1 (reviewer recommendation from Phase 4): `image` uses `docker/setup-buildx-action` + `docker/build-push-action` with `cache-from: type=gha` / `cache-to: type=gha,mode=max`, because the cold build takes ~10 min and the BuildKit cache mount does not persist on fresh runners.
- Deviation 2 (reviewer recommendation from Phase 4): `check` has a step failing when the `ghcr.io/pnpm/pnpm:<version>` tag in `apps/api/Dockerfile` differs from `packageManager` (run locally: both `12.29.0`).
- Jest cache: `actions/cache` on `.cache/jest-<app>` (key: OS + lockfile + Jest config hash), directory passed with `test:ci --cacheDirectory=...`.
- Both workflows use a YAML anchor/alias for the shared `paths` list (supported by GitHub Actions since 2025-09); expand it if the dev prefers no anchors.
- `permissions: contents: read` at workflow level; `image` adds `packages: write`; `cleanup` has `packages: write` only; `smoke` has `permissions: {}`. Concurrency: `api-<ref>` / `mobile-<ref>`, cancel only for pull requests.
- Checks: js-yaml 4.3.3 (already in node_modules, read-only) parsed both files (jobs api: check, image, cleanup, deploy, smoke; mobile: check, build-and-submit); `pnpm -r lint`, `pnpm -r test`, `pnpm typecheck`, `pnpm format:check` pass. AC-7 manual review: each workflow's `paths` lists its app folder, the root config files and its own workflow file only. Real run: BLOCKED until the dev pushes.
**Done when:** both workflows exist, trigger only on their paths, and the check jobs pass on GitHub after the dev's push (AC-7).

### Phase 6 — Project CLAUDE.md
**Status:** Done
**Verified:** 2026-12-11 9cf795c3805eb86dfb0ffe3218efc8f315ba9dbbb8c053beab2454878f532499 exclude=docs/plans/2026-12-11-monorepo-scaffold.md
- [x] Create root `CLAUDE.md` (English) with these sections, using the commands and versions actually produced by Phases 1-5:
  1. **Overview**: Lift Log, Android app (Play Store name "Lift Log", package `com.khucthienphuc.liftlog`) to record weight lifted per gym machine; personal project.
  2. **Repo layout**: root files, `apps/api`, `apps/mobile`, `docs/plans/`, `docs/adr/`, `.github/workflows/`.
  3. **Commands**: install (`pnpm install`), per app dev (`pnpm --filter @liftlog/api dev`, `pnpm --filter @liftlog/mobile start`, plus the dev-client and Expo Go scripts chosen in Phase 3), lint, typecheck, test (`test`, `test:coverage`, `test:ci`), build (root and filtered forms), format; mobile checks (`npx expo-doctor`, `npx expo export --platform android`); Docker commands (marked "ask the dev first"; `docker compose config` is read-only).
  4. **Tech stack and versions**: table from Context (Node 24, pnpm 12.29.0, TS ~6.0.3, Fastify 5 with built-in pino logging (`pino-pretty` dev only), Expo SDK 58 / RN 0.88.2 / React 19.3.0 with `expo-dev-client` (development builds via the EAS `development` profile; Expo Go still usable while no custom native code is needed), Jest 30 (`@swc/jest` for api, `jest-expo` + React Native Testing Library for mobile), ESLint 9 flat (one shared config) + Prettier 3), GHCR public image for the API, nginx-proxy-manager on the VPS, **PostgreSQL** as the chosen database (not implemented yet; major version pinned in the DB plan); rule: Expo-managed deps via `npx expo install`; no package/version change without a ticket.
  5. **Code standards**: TS strict, no `any` without a reason comment, ESLint/Prettier clean, files under ~300-400 lines, JSDoc on exported functions/classes, "why" comments only. API: plugin per route group + JSON schema for request/response, `buildApp` stays side-effect free, relative imports with `.js` (NodeNext), **no `import.meta` and no top-level `await` in `apps/api`** because the API runs as ESM but Jest compiles it to CommonJS with `@swc/jest` (enforced by ESLint `no-restricted-syntax`). Mobile: screens in `src/screens`, pure logic in `src/utils`; public config only through `EXPO_PUBLIC_*` env vars (bundled into the app, so never secrets); API base URL from `EXPO_PUBLIC_API_URL` (placeholder, not wired yet; Android emulator reaches the host as `10.0.2.2`); native libraries are added with `npx expo install` and need a new dev client build.
  6. **Logging (apps/api)**: use `request.log` inside request handlers and `createLogger(bindings)` from `src/lib/logger.ts` outside requests; never `console.log` (ESLint `no-console`); never log secrets, tokens, passwords or full auth headers (redaction is a safety net, not permission); production logs are JSON on stdout, pretty only in development; every request has `reqId` (from `x-request-id` or generated) returned in the `x-request-id` header; 5xx logged at `error` with the error object, 4xx at `info`/`warn`; error responses never include stacks in production. Logs are one JSON object per line so Grafana Loki can parse fields such as `reqId`, `level`, `msg`, `service`; keep messages in `msg` and context in fields, not string-concatenated. Log storage: Docker `json-file` with rotation on the VPS (local copy) plus central storage in Loki, collected by Grafana Alloy from containers labelled `logging=loki` (stack runs outside this repo).
  7. **Testing**: Jest 30 in both apps. API: `@swc/jest` transform to CommonJS, `testEnvironment: node`, routes via `app.inject()`, `jest.config.cjs`; type safety from `tsc --noEmit` (swc does not type-check). Mobile: `jest-expo` preset, components with React Native Testing Library, `jest.config.js`. Commands: `pnpm test` / `pnpm --filter <app> test` (`--maxWorkers=50%`), `test:coverage`, `test:ci` (`--ci --coverage`, no new snapshots). Settings: `clearMocks`/`restoreMocks` true, Jest cache on (cached in CI). Coverage: `coverageProvider: v8`, threshold 80% lines/branches/functions/statements on changed files unless the dev changes it. ESM-only dependency under API tests: add it to `transformIgnorePatterns` exceptions so swc transforms it, or mock it.
  8. **Environments**: local (API `.env` from `.env.example`, `NODE_ENV=development` for pretty logs, `http://localhost:3000`; mobile `.env` from `.env.example`, Expo Go or the dev client build on phone/emulator), production = VPS: API at **`https://liftlog-api.khucthienphuc.name.vn`** (health `https://liftlog-api.khucthienphuc.name.vn/health`) via docker compose (`apps/api/docker-compose.yml`, public GHCR image) behind nginx-proxy-manager (managed outside this repo, TLS via Let's Encrypt with Force SSL, forwards to `liftlog-api:3000` on the external proxy network, sets `X-Request-Id`/`X-Forwarded-*`; API `trustProxy: true` with reason); central logs in Grafana Loki (Loki + Alloy + Grafana compose project outside this repo; Grafana only via NPM with access control or SSH tunnel); mobile via EAS to Play internal track. **Remote test (QAT/UAT)**: none; agents work locally only and never touch production.
  9. **Client policy**: personal project, no AI-use restrictions beyond never committing secrets (`.env`, keystores, service account JSON, tokens); the API image is public, so nothing secret goes into it.
  10. **Git policy**: trunk-based, short-lived feature branches off `main`, Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `ci:`), PRs to `main`; the agent may commit after the reviewer but never pushes; git account Robin Khuc / khucthienphuc@gmail.com (global).
  11. **Docs**: `docs/` (plans in `docs/plans/`, ADRs in `docs/adr/`).
  12. **Skills per framework**: none installed in `.ai/skills/` yet (note as a gap for Fastify 5, Expo SDK 58 and Jest 30).
  13. **Domain glossary (TBD, to be confirmed by the dev)**: machine, exercise, set, rep, weight, unit (kg / lb), each marked "TBD", no business rules.
- [x] **Verify:** `pnpm format:check` passes (CLAUDE.md included or ignored consistently); every command listed in CLAUDE.md exists in a `package.json` script or is an `npx`/`docker` command used in this plan (manual cross-check listed in the report).
**Implementation notes (2026-12-11):**
- CLAUDE.md is Prettier-formatted (not ignored); `pnpm format:check` passes. Sections: items 1-2 and 12 are folded into the intro/layout/Docs sections, Remote test (QAT/UAT) is its own section (template name) instead of inside Environments.
- Facts taken from the repo, not the plan: `start:dev-client` / `start:go`; tracked `apps/api/.env.development`; pnpm settings and `allowBuilds` in `pnpm-workspace.yaml` (no `.npmrc`); pnpm binary copied from `ghcr.io/pnpm/pnpm` in Docker; Jest cache dir set in CI via `--cacheDirectory=.cache/jest-<app>`; `pino ^10.4.0` is a direct API dependency; only the API has a `build` script.
- Checked: every script in CLAUDE.md exists in the three package.json files; `pnpm lint`, `pnpm typecheck`, `pnpm test` (api 4 suites, mobile 2 suites) pass; referenced files exist.
**Done when:** CLAUDE.md exists with all 13 sections and its commands match the repo.

## Dev runbook: EAS and Google Play first-time setup
Dev actions, not agent steps. eas-cli is already installed on the dev's machine; the implementer (when writing docs/README) and the dev verify the exact command names against the installed eas-cli version's docs (`eas --version`, `eas <command> --help`).
1. **pnpm 12 locally**: align local pnpm (10.6.2) to 12.29.0, e.g. `corepack enable` (corepack 0.34.6 ships with Node 24.14) so `packageManager` is honoured, or a global install. Machine-level change, done by the dev before Phase 1.
2. `eas login` (Expo account).
3. From `apps/mobile`: `eas init` — creates the Expo project and writes `extra.eas.projectId` and `owner` into `app.json`. Commit that change. The plan leaves these fields out; nobody invents a projectId.
4. `eas build:configure` only if `eas.json` is missing (this plan provides it, so normally skip).
5. Android upload keystore: run `eas credentials` or the first `eas build -p android --profile production`; let EAS generate and store the upload keystore (never commit keystores).
5a. Dev client: build it once with `eas build -p android --profile development`, install the resulting APK on the phone/emulator, then start Metro with the dev-client script from Phase 3. Rebuild only when native dependencies or native config change.
6. Play Console: create the app "Lift Log" with package `com.khucthienphuc.liftlog`.
7. Upload the first `.aab` by hand to the internal track (Google Play requires the first upload manually; `eas submit` works only afterwards).
8. Google Cloud: create a service account with Play Console access (Play Console > API access); store its JSON key only as GitHub secret `GOOGLE_SERVICE_ACCOUNT_JSON` and/or an EAS secret, never in the repo.
9. expo.dev: create an access token and store it as GitHub secret `EXPO_TOKEN`.
10. GHCR: after the first image push, set package `liftlog-api` visibility to **public** (GitHub > Packages > Package settings).
11. DNS: create an A record `liftlog-api.khucthienphuc.name.vn` -> VPS IP.
12. VPS: ensure the nginx-proxy-manager Docker network exists (name matches `PROXY_NETWORK`, default `proxy`); in NPM create a proxy host for `liftlog-api.khucthienphuc.name.vn` forwarding to `liftlog-api:3000`, request a Let's Encrypt certificate, enable Force SSL, and set `X-Request-Id`/`X-Forwarded-*` headers. Check `curl -fsS https://liftlog-api.khucthienphuc.name.vn/health` after the first deploy, then enable the `deploy` and `smoke` jobs. Add secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` when the deploy job is filled in.

### Central logs (Loki) — outside this repo
Dev actions; no Alloy config, LogQL or Loki config is written by this plan (the dev or a separate infra plan writes it).
- Run Loki + Grafana Alloy + Grafana as their own compose project on the VPS (like nginx-proxy-manager).
- Alloy discovers containers through the Docker socket and keeps only those with label `logging=loki` (the `api` service carries `logging: loki`, `service: liftlog-api`); it ships their stdout to Loki. API logs are JSON, so Loki can extract `reqId`, `level`, `msg`.
- Grafana is not exposed publicly, except through an NPM proxy host with access control (access list / auth), or only via SSH tunnel.
- Set Loki retention so the VPS disk stays bounded (Docker `json-file` rotation still keeps a local copy).

## Verification
| Phase | Check | Command | Pass condition |
| --- | --- | --- | --- |
| 1 | pnpm version | `pnpm --version` | `12.29.0` (else BLOCKED: dev action) |
| 1 | Install | `pnpm install` | exit 0, lockfile created |
| 1 | Format | `pnpm format:check` | exit 0 |
| 1 | ESLint config loads | `npx eslint --print-config package.json` | prints config, no error |
| 1 | Type check / unit / coverage | — | N/A: no TS source or tests yet |
| 2 | Lint | `pnpm --filter @liftlog/api lint` | exit 0 |
| 2 | ESM-safety + no-console rules (AC-8) | scratch file with `console.log(import.meta.url)`, `pnpm --filter @liftlog/api lint`, delete file | lint fails with both rule messages; file removed |
| 2 | Type check | `pnpm --filter @liftlog/api typecheck` | exit 0 |
| 2 | Build | `pnpm --filter @liftlog/api build` | exit 0, `apps/api/dist/server.js` exists |
| 2 | Unit (health, config, logger options, error/404 handlers, request id) | `pnpm --filter @liftlog/api test`; `pnpm --filter @liftlog/api test:ci` | all pass, incl. `logger.test.ts` and `app.test.ts` |
| 2 | Coverage | `pnpm --filter @liftlog/api test:coverage` | >= 80% lines, branches, functions, statements |
| 2 | Boot + endpoints + logs | `pnpm --filter @liftlog/api start`; `curl -i http://localhost:3000/health`; `curl -i -H "x-request-id: abc-123" http://localhost:3000/health`; `curl -i http://localhost:3000/nope`; Ctrl+C | 200 `{"status":"ok"}` + `x-request-id`; `abc-123` echoed and in JSON log (`reqId`, `service`, ISO `time`); 404 JSON; shutdown logged, exit 0 |
| 2 | Dev pretty logs | `pnpm --filter @liftlog/api dev` | human-readable log lines; stop process |
| 2 | Integration / E2E | — | N/A: not set up; routes covered by inject tests |
| 3 | Lint / type check | `pnpm --filter @liftlog/mobile lint`, `pnpm --filter @liftlog/mobile typecheck` | exit 0 |
| 3 | Unit (logic + component) | `pnpm --filter @liftlog/mobile test`; `pnpm --filter @liftlog/mobile test:ci` | all pass, incl. WelcomeScreen render test |
| 3 | Coverage | `pnpm --filter @liftlog/mobile test:coverage` | >= 80% lines, branches, functions, statements |
| 3 | Expo health | `npx expo-doctor` (in `apps/mobile`) | no failed checks |
| 3 | Bundle build | `npx expo export --platform android --output-dir dist` | exit 0 |
| 3 | App config | `npx expo config --type public` | name `Lift Log`, slug `liftlog`, package `com.khucthienphuc.liftlog` |
| 3 | Dev client setup (AC-12) | `pnpm --filter @liftlog/mobile list expo-dev-client`; read `eas.json` | `expo-dev-client` `~58.0.22` (or the SDK 58 version `expo install` resolved); `development` profile `developmentClient: true`, `distribution: internal`, `buildType: apk` |
| 3 | Welcome screen on device | manual, dev on device/emulator | BLOCKED until dev confirms -> N/A (manual, dev-confirmed) |
| 3 | Whole repo | `pnpm lint && pnpm typecheck && pnpm test` | exit 0 |
| 4 | Compose render (AC-11) | `docker compose config` (in `apps/api`, read-only) | no `ports` on `api`; `expose: 3000`; networks `proxy` (external) + `internal`; `json-file`, `max-size: 10m`, `max-file: "5"`; labels `logging: loki`, `service: liftlog-api` |
| 4 | Image build | `docker build -f apps/api/Dockerfile -t liftlog-api:local .` (dev confirmation) | exit 0 |
| 4 | Non-root, prod deps only | `docker run --rm liftlog-api:local whoami`; `docker run --rm liftlog-api:local ls node_modules` (dev confirmation) | `node`; no `pino-pretty`, `jest`, `@swc` |
| 4 | Compose + healthcheck | `docker network create proxy` (if missing), local-only `ports` enabled, `API_IMAGE=liftlog-api:local docker compose up -d`, `docker compose ps`, `curl -i http://localhost:3000/health`, `docker compose logs api`, `docker compose down` (dev confirmation) | `healthy`, 200, JSON log lines |
| 5 | Workflow syntax/paths | manual review | paths match AC-7; `cleanup`, `deploy` and `smoke` have `if: false` |
| 5 | Workflow run | `gh run list --workflow api.yml`, `gh run list --workflow mobile.yml` after the dev pushes | BLOCKED until push; then check jobs succeed |
| 6 | Format / command cross-check | `pnpm format:check`; manual cross-check | exit 0; every command exists |

Unit, coverage and type checks are N/A for Phases 4-6 (no TS source changes), unless the phase changes TS source, in which case Phase 2/3 checks rerun. A phase becomes Tested/Done only when every required check is PASS, or N/A with a reason; BLOCKED is not enough.

## Edge cases & risks
- **pnpm 12 vs pnpm 10 knowledge**: settings (linker default, build-script approval, `.npmrc` vs `pnpm-workspace.yaml` keys, `pnpm deploy` flags) may have changed; the implementer reads the pnpm 12 docs (Phase 1). Local pnpm must be 12.29.0 first (dev action), otherwise the lockfile format differs from CI.
- **Expo + pnpm isolated linker**: Metro/autolinking (and `jest-expo` module resolution) may fail with symlinked `node_modules` depending on SDK; mitigated by the Phase 1 docs check. `node-linker=hoisted` also changes the API install and `pnpm deploy` behaviour (Phase 4).
- **Version mismatches**: npm `latest` of `typescript` (7.0.2), `eslint` (10.16.0), `react-native` (0.89.0) and `react` (19.3.1) are incompatible with Expo SDK 58 / its lint plugins; installing "latest" blindly breaks lint or the app. Use the Context table.
- **ESM-only dependency under CJS API tests**: a pure-ESM package (no CJS export) cannot be `require`d when Jest runs the API as CommonJS. Mitigation: exclude it from `transformIgnorePatterns` so `@swc/jest` transforms it to CJS, or mock it in tests. Fastify 5 itself ships CJS, so the scaffold is not affected.
- **ESM runtime vs CJS tests drift**: code that behaves differently between ESM and CJS (e.g. `import.meta`, top-level await, `__dirname`) passes one mode and fails the other. Mitigation: ESLint `no-restricted-syntax` rule (AC-8); `__dirname`/`require` are already invalid in ESM and fail `tsc` NodeNext type check; the Phase 2 boot check runs the real ESM build.
- **swc does not type-check**: type errors in tests are only caught by `tsc --noEmit`; CI must run `typecheck` (it does in the `check` job).
- **pino transport in tests/production**: `pino-pretty` runs in a worker thread; loading it in production would fail (devDependency missing) and in Jest can leave open handles. Mitigation: transport only when `NODE_ENV=development`; tests use `nodeEnv: 'test'`.
- **Request id spoofing / log injection**: a client can send any `x-request-id`; the validation regex and length limit in `genReqId` bound it; NPM overwrites it with `$request_id` when configured.
- **`trustProxy: true`**: trusts `X-Forwarded-For` from any peer; safe only while the API is reachable solely via the proxy network. If the commented `ports` mapping is enabled on the VPS or IP-based logic (rate limiting) is added, restrict `trustProxy` to the proxy network CIDR (pin the network subnet).
- **Log volume on VPS**: without rotation Docker `json-file` logs grow unbounded; compose sets `max-size: 10m`, `max-file: 5` (~50 MB per container). Local logs are lost when the container is removed; the central copy lives in Loki (outside this repo).
- **Loki collection depends on the label**: if the `logging=loki` label is removed or renamed, Alloy silently stops collecting API logs; the label is part of AC-11. Alloy needs the Docker socket (root-equivalent access on the host), so the monitoring stack must stay off the public network (Dev runbook).
- **`EXPO_PUBLIC_*` values are bundled into the app**: never put secrets there. Android emulator cannot reach the host via `localhost` (use `10.0.2.2`).
- **Dev client builds**: after adding a native dependency, the installed dev client is out of date and must be rebuilt (`eas build --profile development`); Expo Go cannot load native modules it does not ship.
- **External proxy network missing**: `docker compose up` fails if the `${PROXY_NETWORK}` network does not exist on the host; documented in the compose header and Dev runbook.
- **jest-expo peers** (`@react-native/jest-preset ^0.88.1`, `react-server-dom-webpack ~19.3.0`) may not be auto-installed under strict pnpm; missing peers break the preset. Resolve per Expo SDK 58 docs.
- **RNTL 14 / test-renderer**: peer-compatible on paper (checked 2026-12-11); runtime confirmation is the Phase 3 render test. On failure the implementer stops and reports; the dev picks a version.
- **Build-script blocking in pnpm** may skip `@swc/core` / `esbuild` postinstall, leading to missing native binaries.
- **Jest cache in CI**: a stale cache can hide transform-config changes; key the cache on lockfile hash and Jest config file hash.
- **eslint-config-expo flat + typescript-eslint** both register `@typescript-eslint` plugin; scoping by `files` avoids "plugin redefined" errors. Import resolver may need the mobile `tsconfig.json` path.
- **TS 6.0 default changes** (deprecated options, `types` default) can break compile; set options explicitly.
- **Windows dev vs Linux CI/Docker**: line endings handled by `.gitattributes` (`eol=lf`) and `.editorconfig`; path case sensitivity.
- **Signals in Docker**: `CMD ["node", ...]` exec form so Node is PID 1 and receives `SIGTERM`; Node as PID 1 does not reap zombies, acceptable for a single process (`init: true` in compose is an option).
- **Healthcheck on slim image**: no curl, so `node -e fetch(...)` is used.
- **Public GHCR image**: anyone can pull it; it must never contain secrets or `.env` files (`.dockerignore` excludes them; config is env-only). GHCR pricing can change (at least one month's notice per GitHub docs); cleanup keeps 5 versions once enabled.
- **GHCR cleanup on multi-arch images**: deleting versions by count can remove untagged manifests that tagged images still reference; the implementer follows the `delete-package-versions` README for container packages, and the job stays disabled until the first real deploy.
- **EAS**: `eas init` writes project id into `app.json`; first Play submission must be uploaded manually once in Play Console before `eas submit` works (Dev runbook).

## Rollback
Greenfield on `main` with one commit: rollback = revert the scaffold commits (or delete the feature branch before merge). No data, no migrations, nothing deployed by this plan. GHCR images and EAS projects, if the dev creates them, are removed manually in GitHub Packages / expo.dev.

## Decisions for ADR
- **Monorepo with pnpm workspaces** (`apps/api`, `apps/mobile`): sets the repo pattern and tooling for every later feature.
- **pnpm 12.29.0 pinned via `packageManager`** (decided 2026-12-11): CI reads it through `pnpm/action-setup`; developers align locally (corepack or global install). Sets the toolchain baseline and lockfile format.
- **Mobile not containerised; only the API ships as a Docker image to a VPS via docker compose**: deployment pattern for the back-end; mobile goes through EAS.
- **Per-app CI workflows with path filters**: independent pipelines per app; sets the CI pattern.
- **Container registry: GHCR, public image (`ghcr.io/ktphuc1994/liftlog-api`)**, decided 2026-12-11: CI pushes with `GITHUB_TOKEN`, VPS pulls without a token; images must never contain secrets; storage and bandwidth free today (GitHub gives at least one month's notice of change); Docker Hub dropped. Hard to move once CI and the VPS depend on it.
- **Reverse proxy: nginx via nginx-proxy-manager on the VPS** (decided 2026-12-11): TLS by NPM/Let's Encrypt; API joins an external proxy network and publishes no host port; Fastify `trustProxy: true` (reason in Design). Crosses services (NPM managed outside this repo).
- **Logging: Fastify built-in pino, configured centrally in `src/lib/logger.ts`** (decided 2026-12-11): JSON to stdout, pretty only in development, redaction, `x-request-id` correlation, Docker `json-file` rotation on the VPS; no other logger library. Sets the logging pattern for all API code.
- **Database: PostgreSQL** (decided 2026-12-11): not implemented in this scaffold; compose has a commented placeholder on an internal network only. Major version, client/ORM and migration tool are decided in the DB plan.
- **ESLint 9 with one shared flat config, TypeScript 6.0** (decided 2026-12-11): ESLint 10 and TypeScript 7 are not supported by Expo SDK 58's lint plugins / typescript-eslint; version policy follows the Expo SDK.
- **Jest 30 in both apps** (decided 2026-12-11): one test runner across the monorepo; `@swc/jest` for the API (fast, no type-check, `ts-jest` dropped for its `typescript <7` peer and slow type-checking compile), `jest-expo` + React Native Testing Library for mobile. Vitest dropped.
- **API: ESM at runtime, CommonJS under Jest** (decided 2026-12-11): avoids Jest's experimental ESM mode; sets the rule "no `import.meta`, no top-level `await` in `apps/api`" for all future API code.
- **Expo blank TypeScript template (no expo-router) for the scaffold**: routing choice deferred to the first multi-screen plan.
- **Mobile development via `expo-dev-client` development builds** (decided 2026-12-11): EAS `development` profile builds an internal APK dev client; Expo Go kept as a convenience while no custom native code exists. Sets the mobile dev workflow.
- **Central logging: Loki stack outside the repo, selected by container label** (decided 2026-12-11): Loki + Grafana Alloy + Grafana run as a separate compose project on the VPS; Alloy picks containers labelled `logging=loki`; apps only log JSON to stdout. Crosses services.
- **Public API domain `liftlog-api.khucthienphuc.name.vn`** (decided 2026-12-11): TLS via NPM/Let's Encrypt with Force SSL; becomes the mobile app's production `EXPO_PUBLIC_API_URL`, so changing it later needs an app release.

## Open questions
No open question blocks this plan.

Out-of-scope follow-ups (separate plans):
- **Loki monitoring stack config** (separate infra plan): Loki + Alloy + Grafana compose project, Alloy label discovery, Loki retention, Grafana access.
- **Database plan**: PostgreSQL major version, client/ORM, migration tool.
- **Wiring the mobile app to the API** using `EXPO_PUBLIC_API_URL`.

Closed (dev decisions, 2026-12-11): OQ-1 (ESLint 9, one shared config), OQ-2 (GHCR), OQ-3 (component tests = jest-expo + React Native Testing Library), OQ-4 (`expo-dev-client` added; `development` profile is a dev client build), OQ-5 (all defaults accepted: `@liftlog/api` / `@liftlog/mobile`, PORT 3000, `node:24-slim`, `.gitattributes` with `eol=lf` + binary entries, keep `ios`/`web` scripts), OQ-6 (pnpm 12.29.0), OQ-7 (nginx-proxy-manager; domain `liftlog-api.khucthienphuc.name.vn`), OQ-8 (PostgreSQL, confirmed again), OQ-9 (GHCR public; EAS/Play steps moved to the Dev runbook), OQ-10 (RNTL `^14.1.1` + `test-renderer ^1.3.3`, peer-compatible), OQ-11 (cleanup job disabled until the first real deploy), OQ-12 (central logs: Loki stack outside the repo, selected by container label).
