# Authentication mobile: guest mode and Google sign-in (apps/mobile)

- **Status:** Done
- **Date:** 2026-12-22 (updated 2026-12-23 with dev answers: MQ-1..MQ-5 closed)
- **Scope:** Let the user continue as a guest (device-only) or sign in with Google natively, keep the server session token in `expo-secure-store`, restore it on start, and offer sign out, sign out everywhere and delete account in `apps/mobile`.
- **Repo:** `D:\my-projects\fastify-react-native-liftlog-gym-weight-tracker`, source `apps/mobile` (`@liftlog/mobile`), branch off `release/v1.0.0`
- **Related plans:** [2026-12-22-auth-api.md](../api/2026-12-22-auth-api.md) (provides the contract below; both plans state it identically)

## Requirements

### Functional
- **FR-1** First start (no token, no guest flag): Login screen with "Sign in with Google" and "Continue as guest".
- **FR-2** "Continue as guest" stores a guest flag in `expo-secure-store` and opens Home in guest mode. Guest data stays on the device (no data storage yet; no `expo-sqlite` in this plan).
- **FR-3** "Sign in with Google" uses `react-native-nitro-google-signin` (Android Credential Manager, the explicit "Sign in with Google" dialog) configured with `webClientId = EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, sends the returned `idToken` to `POST /auth/google`, stores `token` and a minimal user snapshot (`id`, `email`, `displayName`, `avatarUrl`) in secure storage, removes the guest flag if set, and opens Home signed in. User cancel returns to Login silently.
- **FR-4** On start with a stored token, Home opens signed in from the cached user snapshot right away, then `GET /me` checks the session: 200 → snapshot refreshed; 401 (any `code`) → token and snapshot cleared, Login; network failure or timeout → stay signed in with the snapshot and retry `GET /me` later (when the app returns to the foreground and after any other API call succeeds; no new package, MQ-6). Only a real 401 signs the user out (dev decision, MQ-2).
- **FR-5** Home shows who is signed in (`displayName` or `email`, or "Guest"). Signed in: "Sign out" (`POST /auth/logout`), "Sign out of all devices" (`POST /auth/logout-all`), "Delete account" (confirm dialog, then `DELETE /me`). Guest: only a "Sign in with Google" button (same flow as Login; no account actions). Guest data merge stays in the later sync plan (dev decision, MQ-4).
- **FR-6** Sign out and sign out of all devices clear the local token and snapshot even when the server call fails for any reason: network error, timeout, or any 4xx/5xx response (a session the server did not end then ends by idle timeout; dev decision, MQ-3). Delete account needs the email: when none is cached it calls `GET /me` first, and if that fails, `DELETE /me` is not sent. It clears only after a 204; on failure it shows an error and stays signed in. After sign out, sign out of all devices, delete account, or any 401 from the API: the token and cached user are removed, Google's local sign-in state is cleared (`GoogleOneTapSignIn.signOut()`, through the wrapper), and Login is shown. After a successful delete account, the wrapper calls `GoogleOneTapSignIn.revokeAccess(email)` instead (dev decision, 2026-12-28): it removes the library's stored email and profile and disconnects Lift Log from the Google account; a `revokeAccess` failure (e.g. offline) does not block the local clear or the return to Login.
- **FR-7** `EXPO_PUBLIC_API_URL` is wired (API client base URL); new `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. Missing values fail clearly at start (error screen text), not with an undefined URL.
- **FR-8** Screen switching is state-based in `App.tsx` (no router).

### Non-functional / constraints
- Expo SDK 58: native deps via `npx expo install`; one new dev client build afterwards (the dev runs `eas build`). Expo Go can no longer run the sign-in flow.
- `EXPO_PUBLIC_*` values are public (client IDs are not secrets). Never log the session token or ID token.
- API calls: `fetch` with a timeout (10 s, `AbortController`), JSON only, error mapping by `code`.
- Tests mock the API and the native modules; no test calls a real API or Google. Coverage 80% lines/branches/functions/statements (project setting).
- Files under ~300-400 lines; JSDoc on exported functions and components.

### Acceptance criteria
- **AC-1** Given a fresh install, when the app starts, then Login shows both buttons.
- **AC-2** Given Login, when "Continue as guest" is pressed, then the guest flag is stored and Home shows "Guest"; after an app restart Home is shown again without Login.
- **AC-3** Given Google sign-in succeeds and `POST /auth/google` returns 200, then the token is stored and Home shows the user's name or email; after restart `GET /me` is called and Home is shown.
- **AC-4** Given the user cancels the Google dialog, then Login stays, no error text.
- **AC-5** Given `POST /auth/google` returns 401 `EMAIL_NOT_VERIFIED` / `GOOGLE_TOKEN_INVALID`, 503, or a network error, then Login shows a short message per case and nothing is stored.
- **AC-5a** Given a stored token and no network at start, then Home shows the cached user (signed in), nothing is cleared, and `GET /me` is retried when the app returns to the foreground or another API call succeeds; given a network error on Sign out, then local storage is still cleared and Login is shown.
- **AC-6** Given a stored token that the API rejects with 401, when the app starts or any call returns 401, then storage is cleared and Login is shown.
- **AC-7** Given a signed-in user, "Sign out" / "Sign out of all devices" call the matching endpoint and return to Login; "Delete account" asks for confirmation, calls `DELETE /me` on confirm, then `revokeAccess(email)`, returns to Login; cancel does nothing.
- **AC-8** Given `pnpm --filter @liftlog/mobile lint`, `typecheck`, `test:coverage`, and in `apps/mobile` `npx expo-doctor` and `npx expo export --platform android --output-dir dist`, each succeeds with coverage ≥ 80%.
- **AC-9** Given the new dev client build on a device, the dev completes guest, Google sign-in (against the local or production API), restart, sign out, and delete account (manual, dev-confirmed).

### Non-goals
- Guest data storage, guest-to-account data merge, sync, account linking, other providers, iOS setup, navigation library, offline queue, idempotency, rate limiting, a shared types package between apps.

## Context

### Detected framework, version, template, documents
| Item | Value |
| --- | --- |
| Framework | Expo SDK 58 (`expo ~58.1.5`), React Native 0.88.2, React 19.3.0, `expo-dev-client ~58.0.23`, TypeScript strict (`apps/mobile/package.json`, `tsconfig.json`) |
| Template | `js-fe-csr.md` + `fe-common.md` (closest fit; React Native, no browser, no routes). Phases: API contract + State merged (M2), Routing replaced by state switch, UI (M3); M1 added for native deps |
| Documents | Project `CLAUDE.md`, `README.md` (dev client vs Expo Go), scaffold plan format. No Expo skill installed (gap: Expo SDK 58 and `react-native-nitro-google-signin` 2.3 official docs) |

### Packages to add (dev-approved; resolved 2026-12-28)
| Package | Version | How | Notes |
| --- | --- | --- | --- |
| `react-native-nitro-google-signin` | `2.3.1` (`^2.3.1`) | `npx expo install` | MIT; Android Credential Manager; peers `expo >=49`, `react-native >=0.76`, `react-native-nitro-modules >=0.36` |
| `react-native-nitro-modules` | `0.37.2` (`^0.37.2`) | `npx expo install` | native runtime of the sign-in library; New Architecture |
| `expo-secure-store` | `~58.0.4` | `npx expo install` | the SDK 58 `bundledNativeModules.json` pins `~58.0.4` |
| `zod` | `4.6.7` (`^4.6.7`) | `pnpm --filter @liftlog/mobile add` | JavaScript only, not Expo-managed; same range as the API |

Patch versions required by `expo-doctor` (dev-approved): `expo ~58.1.5`, `expo-dev-client ~58.0.23`, `jest-expo ~58.0.18`.

### Conventions observed
- Entry `index.ts` → `App.tsx`, which renders `WelcomeScreen` (`apps/mobile/App.tsx:3-5`).
- Screens in `src/screens` with `StyleSheet.create` and `expo-status-bar` (`src/screens/WelcomeScreen.tsx`); pure logic in `src/utils` with JSDoc (`src/utils/welcome.ts`) (CLAUDE.md rule).
- Tests next to code; RNTL `render` awaited and `screen.getByText` (`src/screens/WelcomeScreen.test.tsx`).
- Jest: preset `jest-expo`, pnpm-aware `transformIgnorePatterns` (`.pnpm` transformed), `clearMocks`/`restoreMocks`, coverage on `src/**` only, without test files and the shared test helpers in `src/test/` (`apps/mobile/jest.config.js`); `App.tsx` is outside coverage.
- No state library, no HTTP client, no context yet: React state + `fetch` are the baseline.
- `.env.example` documents `EXPO_PUBLIC_API_URL` values incl. emulator `10.0.2.2` (`apps/mobile/.env.example`); `.env` is gitignored, so EAS cloud builds do not see it; public values go into `eas.json` per profile (MQ-5).
- `app.json` has no `plugins` yet; `android.package` `com.khucthienphuc.liftlog`.

### Verification capabilities
| Check | Command / state |
| --- | --- |
| Build / type check | `pnpm --filter @liftlog/mobile typecheck` (`tsc --noEmit`); in `apps/mobile`: `npx expo export --platform android --output-dir dist`; `npx expo-doctor`; `npx expo config --type public` |
| Lint / format | `pnpm --filter @liftlog/mobile lint`; `pnpm format:check` |
| Unit | Jest 30 + `jest-expo` + React Native Testing Library; `pnpm --filter @liftlog/mobile test`; examples `WelcomeScreen.test.tsx`, `welcome.test.ts` |
| Integration | Not set up |
| E2E | Not set up; device flow checked by the dev by hand (manual, dev-confirmed) |
| Coverage | `pnpm --filter @liftlog/mobile test:coverage`, `coverageProvider: v8`, `src/**/*.{ts,tsx}` minus tests and `src/test/**`, threshold 80% each metric (`coverageThreshold.global`) |

## Design

### API contract (identical in the API plan)
Base URL: `EXPO_PUBLIC_API_URL`. JSON bodies. Authenticated = `Authorization: Bearer <token>`.

| Endpoint | Request | Response | Errors (`code`) | Auth |
| --- | --- | --- | --- | --- |
| `POST /auth/google` | `{ "idToken": string }` (1-4096 chars) | `200 { "token": string, "expiresAt": string (ISO 8601), "user": UserDto }` | 400 `VALIDATION_ERROR`; 401 `GOOGLE_TOKEN_INVALID`; 401 `EMAIL_NOT_VERIFIED` (also a verified Google token with no `email` claim, treated as unverified); 503 `UPSTREAM_UNAVAILABLE` | none |
| `POST /auth/logout` | no body | `204` | 401 `UNAUTHENTICATED` / `SESSION_EXPIRED` | Bearer |
| `POST /auth/logout-all` | no body | `204` | 401 `UNAUTHENTICATED` / `SESSION_EXPIRED` | Bearer |
| `GET /me` | — | `200 UserDto` | 401 `UNAUTHENTICATED` / `SESSION_EXPIRED` | Bearer |
| `DELETE /me` | — | `204` | 401 `UNAUTHENTICATED` / `SESSION_EXPIRED` | Bearer |

`UserDto` = `{ "id": string (UUID), "email": string, "displayName": string | null, "avatarUrl": string | null, "providers": ["google"], "createdAt": string (ISO 8601) }`.
Error body = `{ "statusCode": number, "error": string, "message": string, "code": string }`. Codes: `VALIDATION_ERROR` (400), `BAD_REQUEST` (other 400), `UNAUTHENTICATED`, `SESSION_EXPIRED`, `GOOGLE_TOKEN_INVALID`, `EMAIL_NOT_VERIFIED` (401), `NOT_FOUND` (404), `UNSUPPORTED_MEDIA_TYPE` (415), `PAYLOAD_TOO_LARGE` (413), `UPSTREAM_UNAVAILABLE` (503), `INTERNAL_ERROR` (500), `HTTP_ERROR` (any other status). Every 401 has `WWW-Authenticate: Bearer`. `expiresAt` is the expiry at issue time; sliding can extend it, so the client treats a 401 (not the timestamp) as the signal to sign out.

The mobile app declares its own Zod schemas and TypeScript types for this contract (no shared package); a change on either side updates both plans.

### Auth state
```mermaid
stateDiagram-v2
  [*] --> loading
  loading --> signedOut: no token, no guest flag
  loading --> guest: guest flag
  signedIn --> signedOut: GET /me 401 (clear storage)
  loading --> signedIn: token + cached user (then GET /me in background)
  signedIn --> signedIn: GET /me network error (keep snapshot, retry later)
  signedOut --> guest: Continue as guest
  signedOut --> signedIn: Google idToken + POST /auth/google 200
  signedIn --> signedOut: logout / logout-all / delete / any 401
  guest --> signedIn: Sign in with Google (guest flag removed)
```
- Pure reducer `authReducer(state, event)` with states `loading | signedOut | guest | signedIn(user)` (unit-tested in `src/utils`).
- `AuthProvider` + `useAuth()` hold the reducer and expose `continueAsGuest`, `signInWithGoogle`, `signOut`, `signOutEverywhere`, `deleteAccount`; it bootstraps from storage on mount.
- `App.tsx` picks the screen from the state: `loading` → `WelcomeScreen` (existing, reused as splash), `signedOut` → `LoginScreen`, `guest` / `signedIn` → `HomeScreen`.

### Modules (layout confirmed by the dev, MQ-1)
- `src/config.ts`: `loadConfig()` reads `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and validates them with a Zod schema (must be referenced as literal `process.env.EXPO_PUBLIC_*` for Expo inlining); throws `ConfigError`. `getConfig()` reads and validates once on first use and keeps the result; `App.tsx` makes the first call at start (dev decision, 2026-12-28).
- `src/api/client.ts`: `apiRequest(path, { method, body, token })` with timeout; returns parsed JSON or throws `ApiError { status, code, message }` / `NetworkError`, and declares the `ErrorBody` type; `src/api/auth/auth.ts`: `loginWithGoogle`, `logout`, `logoutAll`, `getMe`, `deleteMe`; `src/api/auth/auth.schemas.ts`: contract types and the Zod schemas of the user and login responses.
- `src/auth/storage.ts`: thin `expo-secure-store` wrapper (`getToken`, `getUser`, `setSession`, `clearSession`, `getGuest`, `setGuest`, `clearGuest`); keys `liftlog.sessionToken`, `liftlog.user` (JSON snapshot `{ id, email, displayName, avatarUrl }`, validated on read; a missing or unreadable snapshot with a token = signed in with a generic "Signed in" line until `GET /me` succeeds), `liftlog.guest`.
- `src/auth/googleSignIn.ts`: the only importer of `react-native-nitro-google-signin` (`signIn` → `{ type: 'success', idToken } | { type: 'cancelled' }`, `signOut`, `revokeAccess`; it calls `configure` on the first sign-in); the flow and error mapping are in the M2 wrapper notes.
- `src/auth/AuthContext.tsx`: provider and hook.
- `src/auth/sessionController.ts`: the session logic behind the provider (bootstrap, `GET /me` retry, sign-in, sign-out, delete), with storage writes run one after another.
- `src/screens/LoginScreen.tsx`, `src/screens/HomeScreen.tsx`: loading/disabled state on buttons while a call runs; error text from `code`. They share `src/screens/GoogleSignInButton.tsx` and `src/screens/useScreenAction.ts` (running action and last error).
- `src/utils/errorMessages.ts` (error to user message) and `src/utils/identity.ts` (identity line).

### Component reuse
| UI need | Existing | Decision | Scope |
| --- | --- | --- | --- |
| Splash while restoring the session | `src/screens/WelcomeScreen` | Reuse | Global |
| Buttons | none (no UI library) | React Native `Button` inside each screen | Module |
| "Sign in with Google" button | none | `src/screens/GoogleSignInButton`, used by Login and Home | Module |
Styles are inline in `StyleSheet.create`; Login and Home text uses the default colour (dev decision, 2026-12-29).

## Affected files
| File | Change |
| --- | --- |
| `apps/mobile/package.json`, `pnpm-lock.yaml` | 3 packages and 3 patch bumps via `npx expo install`; `zod` via `pnpm add` |
| `apps/mobile/app.json` | `plugins`: `expo-secure-store` |
| `apps/mobile/.env.example` | wired note for `EXPO_PUBLIC_API_URL`; `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` |
| `apps/mobile/eas.json` | `env` block per build profile with public values only (MQ-5) |
| `apps/mobile/src/config.ts`, `src/utils/authState.ts` (+tests) | new |
| `apps/mobile/src/api/client.ts`, `src/api/auth/{auth,auth.schemas}.ts` (+tests) | new |
| `apps/mobile/src/auth/{storage,googleSignIn}.ts`, `AuthContext.tsx`, `sessionController.ts` (+tests) | new |
| `apps/mobile/src/test/authTestHarness.ts` (shared provider test setup; `src/test/**` is excluded from coverage in `jest.config.js`) | new |
| `apps/mobile/src/screens/LoginScreen.tsx`, `HomeScreen.tsx` (+tests), `GoogleSignInButton.tsx`, `useScreenAction.ts` | new |
| `apps/mobile/src/utils/errorMessages.ts`, `identity.ts` (+tests) | new |
| `apps/mobile/App.tsx` | `AuthProvider` + state switch |
| `README.md`, `CLAUDE.md` | env vars wired; Expo Go cannot run the app; dev client rebuild |
| `apps/mobile/package.json` | no `start:go` script (Expo Go cannot run the app) |

## Implementation steps

### Phase M1 — Native dependencies, config, docs confirmation
**Status:** Done
**Verified:** 2026-12-28 37105b1fd58e32b3e013aa88bc525307caa3457e04a811d08694978f7f4633eb exclude=docs/plans/mobile/2026-12-22-auth-mobile.md
- [x] Docs confirmation (official docs and installed package source): (a) Android uses Credential Manager and `configure({ webClientId })` with the Web client ID gives an `idToken` whose `aud` is that ID; (b) whether an Android-only app with an explicit `webClientId` needs the config plugin, without Firebase; (c) the sign-in API, response guards, `statusCodes`, `signOut`, `revokeAccess`; (d) nonce behaviour; (e) New Architecture and Expo SDK 58 requirements; (f) Jest mocking; (g) whether `expo-secure-store` needs a plugin entry on Android.
- [x] `npx expo install react-native-nitro-google-signin react-native-nitro-modules expo-secure-store` (in `apps/mobile`); record resolved versions; `app.json` plugins per the docs.
- [x] `.env.example`: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=` (placeholder, public value).
- [x] `eas.json`: `env` per profile with public values only: `preview` and `production` get `EXPO_PUBLIC_API_URL=https://liftlog-api.khucthienphuc.name.vn` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<Web client ID from the dev>`; `development` gets the client ID only (its JS comes from local Metro, which reads `apps/mobile/.env`). The Web client ID is a value the dev supplies after runbook step 2; until then this step is BLOCKED (no placeholder committed). Confirm in the EAS docs for the installed eas-cli that `build.<profile>.env` is inlined for `EXPO_PUBLIC_*`.
- [x] **Verify:** `pnpm --filter @liftlog/mobile lint`; `pnpm --filter @liftlog/mobile typecheck`; `pnpm --filter @liftlog/mobile test:coverage` (≥ 80%, existing tests); in `apps/mobile`: `npx expo-doctor` (no failed checks), `npx expo config --type public` (plugins listed), `npx expo export --platform android --output-dir dist`.
**Done when:** the docs items are confirmed in the report and all checks pass; the dev can start the new dev client build.

M1 notes (docs and installed package, 2026-12-28; docs root https://react-native-nitro-google-sign-in.github.io/docs):
- Installed: `react-native-nitro-google-signin` 2.3.1, `react-native-nitro-modules` 0.37.2 (brings `nitro-core` 0.37.2), `expo-secure-store` 58.0.4; `expo` 58.1.5, `expo-dev-client` 58.0.23, `jest-expo` 58.0.18. `expo-doctor` 20/20.
- Android: `signIn()` (authorized accounts) and `createAccount()` (all accounts) use Credential Manager `GetGoogleIdOption`; `presentExplicitSignIn()` uses `GetSignInWithGoogleOption`. All receive the configured ID as server client ID, so `aud` is the Web client ID (`/guide/usage`, `/setup/google-cloud`). The Android OAuth client is matched by package + SHA-1. The app signs in with `presentExplicitSignIn()` only.
- Config plugin: not listed. Android needs no plugin with an explicit `webClientId` and no `google-services.json` (`/setup/android`); autolinking registers both native packages. The installed `plugin/withNitroGoogleSignIn.js` does only iOS work without Firebase and throws without `iosUrlScheme`; `/setup/expo` asks for the plugin without saying it is iOS-only in that case. No Firebase.
- API: `GoogleOneTapSignIn.configure / signIn / createAccount / presentExplicitSignIn` resolve `{ type: 'success' | 'noSavedCredentialFound' | 'cancelled', data }` (`data.idToken`, `data.user`); guards `isSuccessResponse`, `isNoSavedCredentialFoundResponse`, `isCancelledResponse`, `isErrorWithCode`; errors carry a `statusCodes` value (`/guide/api-reference`).
- Nonce: generated per request when not configured; only a caller-configured nonce has to be checked by the backend (`/guide/usage`). The API does not check `nonce`.
- Requirements: the library's README asks for React Native 0.76 or newer and `react-native-nitro-modules`; this app is on RN 0.88.2, which runs on the New Architecture only. The library needs a dev client (not Expo Go); no SDK 58 note in its docs.
- `expo-secure-store`'s plugin entry adds the Android Auto Backup exclusion rules for SecureStore.
- `eas.json` `build.<profile>.env` is set in the EAS build environment (https://docs.expo.dev/eas/json/), and Metro inlines `EXPO_PUBLIC_*` variables from that environment into the bundle (https://docs.expo.dev/guides/environment-variables/); eas-cli 28.5.0 is installed. The first `preview` build shows the values in the app.
- Jest (M2): no shipped mock. Importing the library in a `jest-expo` test fails (ESM `nitro-core`, and there is no native module), so tests use a `jest.mock('react-native-nitro-google-signin', factory)` that supplies every member the wrapper imports; with a factory no `transformIgnorePatterns` or `moduleNameMapper` change is needed. Other tests mock `src/auth/googleSignIn.ts`.
- The native build is first verified by the `development` EAS build (runbook step 4): the JS export does not compile Android code.
- Native build checked by the dev (2026-12-28): the `development` EAS build succeeded, installed on a phone, and loads the app with Metro (`start:dev-client`).

### Phase M2 — Auth state, API client, session bootstrap
**Status:** Done
**Verified:** 2026-12-28 3cfc618512c15674ad147a1428bc4236d233937d16ee3f23c5e2553d52ca6d50 exclude=docs/plans/mobile/2026-12-22-auth-mobile.md
- [x] `src/config.ts`, `src/api/client.ts`, `src/api/auth/*`, `src/auth/storage.ts`, `src/auth/googleSignIn.ts`, `src/utils/authState.ts`, `src/auth/AuthContext.tsx` per Design (FR-4 offline start from the cached snapshot; retry on `AppState` `active` and after any other successful API call, MQ-6).
- API layout (dev decision, 2026-12-28): API code is grouped by resource (`src/api/<resource>/` with `<resource>.ts`, `<resource>.schemas.ts` and tests); the shared transport is `src/api/client.ts`. Imports name the real file (no `index.ts` barrels).
- `POST /auth/logout`, `POST /auth/logout-all` and `DELETE /me` take no body, so the client sends no `content-type` header on them (Fastify answers 400 to `content-type: application/json` with an empty body).
- Validation (dev decision, 2026-12-28): `zod` `^4.6.7` (same range as the API, added to `apps/mobile`) validates the public configuration and the API responses. `POST /auth/google` and `GET /me` must have the contract's fields and types, with ISO 8601 timestamps (`id` is read as any string; unknown fields are dropped); any other shape is `ApiError(200, 'HTTP_ERROR', 'Unexpected response')`. A cached user snapshot that does not match reads as no user. The user schema accepts any string in `providers` (dev decision, 2026-12-28): the app does not act on it, so a provider added to the API later does not make an older app version reject the user.
- Google wrapper: `configure({ webClientId })` once (no `nonce`, scopes or offline access), then `checkPlayServices()`, `presentExplicitSignIn()` (the dialog offers all device accounts and "Add account"). `cancelled` is a result, not an error. Map thrown `statusCodes` to user messages: `PLAY_SERVICES_NOT_AVAILABLE` (update Google Play services), `DEVELOPER_ERROR` (sign-in is not set up for this build), any other code, `noSavedCredentialFound` or a success without ID token (sign-in failed, try again). `signOut()` failures (`SIGN_OUT_FAILED`) do not block local sign-out. The wrapper also exposes `revokeAccess(email)` for delete account; its failures (`REVOKE_ACCESS_FAILED`) do not block the local clear.
- Reference while coding: the library's own agent notes in `node_modules/react-native-nitro-google-signin/skills/react-native-nitro-google-signin/` (`SKILL.md`, `reference.md`, `examples.md`) are read as docs; they are not installed as an agent skill (dev decision, 2026-12-28).
- [x] `apps/mobile/.env.example`: replace "not read by any code yet" with what reads each variable (`src/config.ts`).
- Configuration (dev decision, 2026-12-28): `getConfig()` reads and validates once on first use and keeps the result; a failed load keeps nothing. `App.tsx` makes the first call at start and shows the configuration error; `apiRequest` and the Google wrapper use `getConfig()`.
- Error mapping: a Google sign-in error with an unknown **or missing** `code` takes the generic message (the library derives `code` from the native error text).
- Behaviours (dev-confirmed, 2026-12-28):
  - The configuration error text is `Missing configuration: <variable names>`.
  - A 401 from `POST /auth/google` clears Google's local sign-in state; a 503 or a network error does not.
  - Delete account gets the email with `GET /me` when none is cached. A failure of that call is handled like a failed delete: `DELETE /me` is not sent and the user stays signed in (a 401 signs out).
  - `GET /me` answering 500, 503 or an unreadable body is treated like offline: stay signed in and retry.
  - Unreadable secure storage at start shows Login and deletes nothing.
  - Clearing the session tries the token key and the user key once each, with no retry loop.
- [x] `App.tsx` wraps in `AuthProvider` and switches screens; Login/Home are minimal placeholders until M3.
- [x] Tests: config (present, missing, trailing slash, `getConfig` reads once and does not keep a failed load); response and snapshot schema rejections, unknown fields dropped; API client (200, 204, each error `code`, non-JSON error body, network failure, timeout, Authorization header set only with a token); auth API functions (paths, methods, bodies); storage wrapper with `expo-secure-store` mocked; google wrapper with the library mocked (success, cancel, no credential, success without ID token, Play Services missing, `DEVELOPER_ERROR`, other error); reducer transitions; provider bootstrap (no token, guest, token + snapshot + 200 refreshes snapshot, token + 401 clears storage, token + network error keeps signed in, retry on foreground and after another successful call, corrupt snapshot); sign out with network failure still clears; guest → Google success removes the guest flag.
- [x] **Verify:** `pnpm --filter @liftlog/mobile lint`; `typecheck`; `test:coverage` (≥ 80%); `npx expo export --platform android --output-dir dist`.
**Done when:** the provider reaches the right state for every bootstrap case in tests.

### Phase M3 — Login, Home, sign out, delete account UI
**Status:** Done
**Verified:** 2026-12-29 dbc60efb57d689f8f1f008a6e98ed8b2edbc190c2dbee69a117fd879f7c14870 exclude=docs/plans/mobile/2026-12-22-auth-mobile.md
**Manual check (dev-confirmed):** AC-9 (N/A, manual): on the device, guest, restart to Home as Guest, Google sign-in shows the identity, restart keeps the session, sign out to Login, delete account (Cancel then Delete) to Login, and after sign-out the sign-in dialog lists both device accounts, 2026-12-29
- [x] `LoginScreen`: Google button (busy state, error text per `code`: `EMAIL_NOT_VERIFIED`, `GOOGLE_TOKEN_INVALID`, `UPSTREAM_UNAVAILABLE`, network), guest button.
- [x] `HomeScreen`: identity line; signed in: Sign out, Sign out of all devices, Delete account (`Alert.alert` confirm); guest: only "Sign in with Google"; Sign out / Sign out of all devices clear locally even on network failure (FR-6); Delete account clears only after 204, then calls the wrapper's `revokeAccess(email)` (failure does not block).
- [x] Docs: README mobile section (env vars, Expo Go limitation, dev client rebuild).
- [x] Tests (RNTL): each button, busy/disabled state, each error message, cancel, delete confirm and cancel, guest view.
- [x] Provider tests: a `GET /me` in flight during sign-out; a 401 arriving during delete account, including a 401 from the `GET /me` email lookup; `revokeAccess` runs only after `DELETE /me`.
- [x] `src/test/authTestHarness.ts`: one-line JSDoc on `storeSession`, `renderAuth`, `expectState`, `meCalls`; its header comment names `src/auth/googleSignIn` as the module to mock.
- [x] **Verify:** `pnpm --filter @liftlog/mobile lint`; `typecheck`; `test:coverage` (≥ 80%); in `apps/mobile`: `npx expo-doctor`, `npx expo export --platform android --output-dir dist`; `pnpm format:check`; manual device check AC-9 on the new dev client (dev; BLOCKED until confirmed → N/A (manual, dev-confirmed)).
**Done when:** all automated checks pass and the dev confirms AC-9 on a device.

M3 notes:
- Sign-in uses `presentExplicitSignIn()` only (dev decision, 2026-12-29): the app starts sign-in only from the button, and `signIn()` lists only previously authorized accounts.
- Screen texts confirmed by the dev (2026-12-29): the error, dialog, button, busy and identity texts in `src/utils/errorMessages.ts`, `src/utils/identity.ts` and the screens.
- The `start:go` script is removed and the Expo Go lines in `CLAUDE.md` say the app runs only in the dev client (dev decision, 2026-12-29).
- Error texts are in `src/utils/errorMessages.ts`. A Google sign-in failure shows its own message; any other API code gets the generic one. A failed delete shows the network text or the delete text.
- While an action runs, every button of the screen is disabled. The pressed Google or account button shows a progress title; "Continue as guest" keeps its title.
- The identity line is the display name, else the email, else "Signed in" (no cached user), or "Guest".
- Dev decisions (2026-12-29): the error text on Login and Home is a polite live region (`accessibilityLiveRegion="polite"`, role `alert`); the README mobile section and the `CLAUDE.md` "Local mobile" row describe the `EXPO_PUBLIC_*` values (API URL for emulator and phone, Metro and EAS sources, web client ID in `GOOGLE_CLIENT_IDS`).

**Automated checks passed:** 2026-12-29 dbc60efb57d689f8f1f008a6e98ed8b2edbc190c2dbee69a117fd879f7c14870 exclude=docs/plans/mobile/2026-12-22-auth-mobile.md

## Verification
| Phase | Check | Command | Pass condition |
| --- | --- | --- | --- |
| M1-M3 | Lint | `pnpm --filter @liftlog/mobile lint` | exit 0 |
| M1-M3 | Type check | `pnpm --filter @liftlog/mobile typecheck` | exit 0 |
| M1-M3 | Unit + coverage | `pnpm --filter @liftlog/mobile test:coverage` | all pass; ≥ 80% lines, branches, functions, statements |
| M1-M3 | Bundle | `npx expo export --platform android --output-dir dist` (in `apps/mobile`) | exit 0 |
| M1, M3 | Expo health | `npx expo-doctor` (in `apps/mobile`) | no failed checks |
| M1 | Config plugin | `npx expo config --type public` | `plugins` is `expo-secure-store` only, package unchanged |
| M1, M3 | Format | `pnpm format:check` | exit 0 |
| M3 | Device flow (AC-9) | dev on the new dev client | BLOCKED until the dev confirms → N/A (manual, dev-confirmed) |
| M1-M3 | Integration / E2E | — | N/A: not set up |

A phase is Tested/Done only when every required check is PASS, or N/A with a reason; BLOCKED is not enough.

## Dev runbook (Google Cloud and builds)
Dev actions, not agent steps.
1. **OAuth consent screen** (Google Cloud project of the app): External; app name "Lift Log"; scopes `openid`, `email`, `profile`; while in Testing only listed test users can sign in, so add your accounts, and publish before a wider release (check the console's current requirements).
2. **Web client** (type "Web application", no redirect URIs needed): its client ID goes to the API `GOOGLE_CLIENT_IDS` and to mobile `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
3. **Android clients** (type "Android", package `com.khucthienphuc.liftlog`): two are needed, one per signing certificate SHA-1. No client ID from these goes into the app.
   - EAS keystore (upload key) SHA-1 (`eas credentials`), for EAS-installed APKs (`development`, `preview`).
   - Play Console app signing key SHA-1 (Play Console > App integrity), for Play-installed builds.
4. **Dev client**: after M1, `eas build -p android --profile development`, install, start Metro with `pnpm --filter @liftlog/mobile start:dev-client`. Expo Go cannot run Google sign-in.
5. **Local API from the device**: `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000` (emulator) or the PC's LAN IP (phone); the API plan runbook covers its `.env` and migrations.
6. `DEVELOPER_ERROR` means an OAuth misconfiguration: wrong or missing SHA-1 or package name on the Android client, or a non-Web client ID in `webClientId`. A missing SHA-1 (typically Play App Signing on a Play build) can also appear as `cancelled` after picking an account, with no error.

## Edge cases & risks
- **EAS builds do not read the gitignored `.env`**: values come from `eas.json` `env`; a missing value fails at start with the FR-7 error text, which the dev sees on the first preview build.
- **Stale snapshot offline**: a session revoked elsewhere (logout-all, delete on another device) still shows signed in until the next successful `GET /me` returns 401. Accepted with MQ-2.
- **SHA-1 mismatch per build type** (Play signing vs upload vs dev keystore) breaks sign-in only on that build.
- **Small maintainer base** of the sign-in library: mitigated by the single wrapper `src/auth/googleSignIn.ts`.
- **Compatibility table**: the package's `compatibility.json` lists only 2.0.x up to RN 0.87; 2.3.1 on RN 0.88.2 satisfies the peer range but is not listed, so the dev client build and AC-9 are the proof.
- **Silent `cancelled`**: a missing SHA-1 can look like a user cancel, which the app ignores; check the Android client SHA-1 values first when sign-in "does nothing".
- **Library local data**: it keeps the last ID token and profile encrypted in its own preferences; `signOut()` removes the ID token and last-user key, only `revokeAccess()` removes the email and profile.
- **Expo Go** cannot run the app: the sign-in library creates its native object at import, and `App.tsx` imports it through `AuthProvider`. Use the dev client.
- **SecureStore limits**: values are small strings; the cached user JSON stays well below the size warning; storage can be wiped on reinstall (token lost → Login).
- **Failed session clear**: the session ends in memory even when a secure storage delete fails. If the token stays stored after a sign-out that did not reach the server, it may still be valid, so the next start can restore that session. Accepted as very rare: the user can sign out again.
- **401 races**: two requests failing at once must clear storage once (reducer idempotent).
- **Deleted account on another device**: the next call gets 401 and returns to Login.

## Rollback
Revert the branch commits and rebuild the dev client without the native module. No data migration on the device (secure-store keys are simply ignored by older builds).

## Decisions for ADR
- **Native Google Sign-In on the device, ID token verified by the API (no browser OAuth redirect)**: uses the Android account picker; ties sign-in to package + SHA-1 registration.
- **`react-native-nitro-google-signin` as the sign-in library**: free (MIT) access to Android Credential Manager; the alternatives are a free library on the legacy Google Sign-In SDK (https://developer.android.com/identity/legacy/gsi) or a paid Credential Manager one, and a browser-based OAuth flow. Trade-off: small maintainer base, contained by one wrapper.
- **Guest mode is device-only; Google accounts get server sessions**: guest data never reaches the server until a later sync/merge plan.
- **Session token and guest flag in `expo-secure-store`**: encrypted at rest via Android Keystore; sets where credentials live on the device.
- **Offline-tolerant session: the cached user snapshot keeps the app signed in; only an API 401 signs out; local sign-out never waits for the server**: fits the local-first direction; a revoked session is noticed at the next successful call.
- **State-based screen switch, no router (for now)**: routing library deferred to the first plan that needs real navigation.

## Open questions
No open question blocks M2/M3 code.

Closed (dev, 2026-12-28): delete account calls `revokeAccess(email)` after `DELETE /me` returns 204 (FR-6); the library's agent skill is not installed, its files are read as docs.

Closed (dev, 2026-12-23): MQ-1 (folders `src/api`, `src/auth`), MQ-2 (offline start shows the cached user snapshot and stays signed in; only a real 401 signs out; `GET /me` retried when online), MQ-3 (sign out clears locally even if the server call fails), MQ-4 (guest Home shows only "Sign in with Google"; on success the guest flag is removed; merge in the later sync plan), MQ-5 (`env` per build profile in `eas.json`, public values only), MQ-6 (retry `GET /me` when `AppState` becomes `active` and after any other API call succeeds; no `@react-native-community/netinfo`).
- **Outside these plans**: Google Play's account-deletion web URL requirement, Data safety form and privacy policy (own ticket).
