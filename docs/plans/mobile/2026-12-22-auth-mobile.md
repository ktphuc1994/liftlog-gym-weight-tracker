# Authentication mobile: guest mode and Google sign-in (apps/mobile)

- **Status:** Approved
- **Date:** 2026-12-22 (updated 2026-12-23 with dev answers: MQ-1..MQ-5 closed)
- **Scope:** Let the user continue as a guest (device-only) or sign in with Google natively, keep the server session token in `expo-secure-store`, restore it on start, and offer sign out, sign out everywhere and delete account in `apps/mobile`.
- **Repo:** `D:\my-projects\fastify-react-native-liftlog-gym-weight-tracker`, source `apps/mobile` (`@liftlog/mobile`), branch off `release/v1.0.0`
- **Related plans:** [2026-12-22-auth-api.md](../api/2026-12-22-auth-api.md) (provides the contract below; both plans state it identically)

## Requirements

### Functional
- **FR-1** First start (no token, no guest flag): Login screen with "Sign in with Google" and "Continue as guest".
- **FR-2** "Continue as guest" stores a guest flag in `expo-secure-store` and opens Home in guest mode. Guest data stays on the device (no data storage yet; no `expo-sqlite` in this plan).
- **FR-3** "Sign in with Google" uses `@react-native-google-signin/google-signin` with `webClientId = EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, sends the returned `idToken` to `POST /auth/google`, stores `token` and a minimal user snapshot (`id`, `email`, `displayName`, `avatarUrl`) in secure storage, removes the guest flag if set, and opens Home signed in. User cancel returns to Login silently.
- **FR-4** On start with a stored token, Home opens signed in from the cached user snapshot right away, then `GET /me` checks the session: 200 → snapshot refreshed; 401 (any `code`) → token and snapshot cleared, Login; network failure or timeout → stay signed in with the snapshot and retry `GET /me` later (when the app returns to the foreground and after any other API call succeeds; no new package, MQ-6). Only a real 401 signs the user out (dev decision, MQ-2).
- **FR-5** Home shows who is signed in (`displayName` or `email`, or "Guest"). Signed in: "Sign out" (`POST /auth/logout`), "Sign out of all devices" (`POST /auth/logout-all`), "Delete account" (confirm dialog, then `DELETE /me`). Guest: only a "Sign in with Google" button (same flow as Login; no account actions). Guest data merge stays in the later sync plan (dev decision, MQ-4).
- **FR-6** Sign out and sign out of all devices clear the local token and snapshot even when the server call fails with a network error or timeout (the server session then ends by idle timeout; dev decision, MQ-3). Delete account clears only after a 204; on failure it shows an error and stays signed in. After sign out, sign out of all devices, delete account, or any 401 from the API: the token and cached user are removed, Google's local sign-in state is cleared (`GoogleSignin.signOut()`), and Login is shown.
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
- **AC-7** Given a signed-in user, "Sign out" / "Sign out of all devices" call the matching endpoint and return to Login; "Delete account" asks for confirmation, calls `DELETE /me` on confirm, returns to Login; cancel does nothing.
- **AC-8** Given `pnpm --filter @liftlog/mobile lint`, `typecheck`, `test:coverage`, and in `apps/mobile` `npx expo-doctor` and `npx expo export --platform android --output-dir dist`, each succeeds with coverage ≥ 80%.
- **AC-9** Given the new dev client build on a device, the dev completes guest, Google sign-in (against the local or production API), restart, sign out, and delete account (manual, dev-confirmed).

### Non-goals
- Guest data storage, guest-to-account data merge, sync, account linking, other providers, iOS setup, navigation library, offline queue, idempotency, rate limiting, a shared types package between apps.

## Context

### Detected framework, version, template, documents
| Item | Value |
| --- | --- |
| Framework | Expo SDK 58 (`expo ~58.1.2`), React Native 0.88.2, React 19.3.0, `expo-dev-client ~58.0.22`, TypeScript strict (`apps/mobile/package.json`, `tsconfig.json`) |
| Template | `js-fe-csr.md` + `fe-common.md` (closest fit; React Native, no browser, no routes). Phases: API contract + State merged (M2), Routing replaced by state switch, UI (M3); M1 added for native deps |
| Documents | Project `CLAUDE.md`, `README.md` (dev client vs Expo Go), scaffold plan format. No Expo skill installed (gap: Expo SDK 58 and google-signin v17 official docs) |

### Packages to add (dev-approved; resolved 2026-12-22)
| Package | Version | How | Notes |
| --- | --- | --- | --- |
| `@react-native-google-signin/google-signin` | `17.0.0` (npm `latest`, 17.x) | `npx expo install @react-native-google-signin/google-signin` | peers `expo >=52.0.40`; ships `app.plugin.js` (config plugin); ESM `lib/module` |
| `expo-secure-store` | `~58.0.4` | `npx expo install expo-secure-store` | the SDK 58 `bundledNativeModules.json` pins `~58.0.4` |

### Conventions observed
- Entry `index.ts` → `App.tsx`, which renders `WelcomeScreen` (`apps/mobile/App.tsx:3-5`).
- Screens in `src/screens` with `StyleSheet.create` and `expo-status-bar` (`src/screens/WelcomeScreen.tsx`); pure logic in `src/utils` with JSDoc (`src/utils/welcome.ts`) (CLAUDE.md rule).
- Tests next to code; RNTL `render` awaited and `screen.getByText` (`src/screens/WelcomeScreen.test.tsx`).
- Jest: preset `jest-expo`, pnpm-aware `transformIgnorePatterns` (`.pnpm` transformed), `clearMocks`/`restoreMocks`, coverage on `src/**` only (`apps/mobile/jest.config.js`); `App.tsx` is outside coverage.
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
| Coverage | `pnpm --filter @liftlog/mobile test:coverage`, `coverageProvider: v8`, `src/**/*.{ts,tsx}` minus tests, threshold 80% each metric (`coverageThreshold.global`) |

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

The mobile app declares its own TypeScript types for this contract (no shared package); a change on either side updates both plans.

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
- `src/utils/env.ts`: reads and validates `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (must be referenced as literal `process.env.EXPO_PUBLIC_*` for Expo inlining).
- `src/api/client.ts`: `apiRequest(path, { method, body, token })` with timeout; returns parsed JSON or throws `ApiError { status, code, message }` / `NetworkError`; `src/api/auth.ts`: `loginWithGoogle`, `logout`, `logoutAll`, `getMe`, `deleteMe`; `src/api/types.ts`: contract types.
- `src/auth/storage.ts`: thin `expo-secure-store` wrapper (`getToken`, `setSession`, `clearSession`, `getGuest`, `setGuest`, `clearGuest`); keys `liftlog.sessionToken`, `liftlog.user` (JSON snapshot `{ id, email, displayName, avatarUrl }`, validated on read; a missing or unreadable snapshot with a token = signed in with a generic "Signed in" line until `GET /me` succeeds), `liftlog.guest`.
- `src/auth/googleSignIn.ts`: wrapper over the library (`configure`, `hasPlayServices`, `signIn` → `{ type: 'success', idToken } | { type: 'cancelled' }`, `signOut`), so the rest of the app never imports the native module.
- `src/auth/AuthContext.tsx`: provider and hook.
- `src/screens/LoginScreen.tsx`, `src/screens/HomeScreen.tsx`: loading/disabled state on buttons while a call runs; error text from `code`.

### Component reuse
| UI need | Existing | Decision | Scope |
| --- | --- | --- | --- |
| Splash while restoring the session | `src/screens/WelcomeScreen` | Reuse | Global |
| Buttons | none (no UI library) | React Native `Pressable` / `Button` inside each screen | Module |
No shared color declarations exist (styles are inline in `StyleSheet.create`); screens follow `WelcomeScreen` styles.

## Affected files
| File | Change |
| --- | --- |
| `apps/mobile/package.json`, `pnpm-lock.yaml` | 2 packages via `npx expo install` |
| `apps/mobile/app.json` | `plugins`: google-signin config plugin (and `expo-secure-store` if its docs require it) |
| `apps/mobile/.env.example` | wired note for `EXPO_PUBLIC_API_URL`; `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` |
| `apps/mobile/eas.json` | `env` block per build profile with public values only (MQ-5) |
| `apps/mobile/src/utils/env.ts`, `src/utils/authState.ts` (+tests) | new |
| `apps/mobile/src/api/{client,auth,types}.ts` (+tests) | new |
| `apps/mobile/src/auth/{storage,googleSignIn}.ts`, `AuthContext.tsx` (+tests) | new |
| `apps/mobile/src/screens/LoginScreen.tsx`, `HomeScreen.tsx` (+tests) | new |
| `apps/mobile/App.tsx` | `AuthProvider` + state switch |
| `README.md`, `CLAUDE.md` | env vars wired; Expo Go cannot run sign-in; dev client rebuild |

## Implementation steps

### Phase M1 — Native dependencies, config, docs confirmation
**Status:** Approved
- [ ] Docs confirmation first (official docs of the exact versions; report each item as confirmed or different, stop if different): (1) google-signin 17.x: which API is free (the "original" `GoogleSignin` module) and whether it needs a paid/sponsor package; (2) passing `webClientId` (Web client) makes `signIn()` return an `idToken` whose `aud` is the Web client ID, and the Android OAuth client is matched by package + SHA-1 only; (3) Expo SDK 58 config-plugin setup without Firebase (`app.json` plugin entry, options); (4) response shape of `signIn()` / cancel / `statusCodes` in v17; (5) whether `expo-secure-store` needs a plugin entry on Android; (6) Jest mocking guidance for google-signin.
- [ ] `npx expo install @react-native-google-signin/google-signin expo-secure-store` (in `apps/mobile`); record resolved versions; `app.json` plugins per the docs.
- [ ] `.env.example`: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=` (placeholder, public value).
- [ ] `eas.json`: `env` per profile with public values only: `preview` and `production` get `EXPO_PUBLIC_API_URL=https://liftlog-api.khucthienphuc.name.vn` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<Web client ID from the dev>`; `development` gets the client ID only (its JS comes from local Metro, which reads `apps/mobile/.env`). The Web client ID is a value the dev supplies after runbook step 2; until then this step is BLOCKED (no placeholder committed). Confirm in the EAS docs for the installed eas-cli that `build.<profile>.env` is inlined for `EXPO_PUBLIC_*`.
- [ ] **Verify:** `pnpm --filter @liftlog/mobile lint`; `pnpm --filter @liftlog/mobile typecheck`; `pnpm --filter @liftlog/mobile test:coverage` (≥ 80%, existing tests); in `apps/mobile`: `npx expo-doctor` (no failed checks), `npx expo config --type public` (plugin listed), `npx expo export --platform android --output-dir dist`.
**Done when:** the docs items are confirmed in the report and all checks pass; the dev can start the new dev client build.

### Phase M2 — Auth state, API client, session bootstrap
**Status:** Approved
- [ ] `src/utils/env.ts`, `src/api/*`, `src/auth/storage.ts`, `src/auth/googleSignIn.ts`, `src/utils/authState.ts`, `src/auth/AuthContext.tsx` per Design (FR-4 offline start from the cached snapshot; retry on `AppState` `active` and after any other successful API call, MQ-6).
- `POST /auth/logout`, `POST /auth/logout-all` and `DELETE /me` take no body, so the client sends no `content-type` header on them (Fastify answers 400 to `content-type: application/json` with an empty body).
- [ ] `App.tsx` wraps in `AuthProvider` and switches screens; Login/Home are minimal placeholders until M3.
- [ ] Tests: env (present, missing, trailing slash); API client (200, 204, each error `code`, non-JSON error body, network failure, timeout, Authorization header set only with a token); auth API functions (paths, methods, bodies); storage wrapper with `expo-secure-store` mocked; google wrapper with the library mocked (success, cancel, Play Services missing, error); reducer transitions; provider bootstrap (no token, guest, token + snapshot + 200 refreshes snapshot, token + 401 clears storage, token + network error keeps signed in, retry on foreground and after another successful call, corrupt snapshot); sign out with network failure still clears; guest → Google success removes the guest flag.
- [ ] **Verify:** `pnpm --filter @liftlog/mobile lint`; `typecheck`; `test:coverage` (≥ 80%); `npx expo export --platform android --output-dir dist`.
**Done when:** the provider reaches the right state for every bootstrap case in tests.

### Phase M3 — Login, Home, sign out, delete account UI
**Status:** Approved
- [ ] `LoginScreen`: Google button (busy state, error text per `code`: `EMAIL_NOT_VERIFIED`, `GOOGLE_TOKEN_INVALID`, `UPSTREAM_UNAVAILABLE`, network), guest button.
- [ ] `HomeScreen`: identity line; signed in: Sign out, Sign out of all devices, Delete account (`Alert.alert` confirm); guest: only "Sign in with Google"; Sign out / Sign out of all devices clear locally even on network failure (FR-6); Delete account clears only after 204.
- [ ] Docs: README mobile section (env vars, Expo Go limitation, dev client rebuild); CLAUDE.md mobile line (`EXPO_PUBLIC_API_URL` wired).
- [ ] Tests (RNTL): each button, busy/disabled state, each error message, cancel, delete confirm and cancel, guest view.
- [ ] **Verify:** `pnpm --filter @liftlog/mobile lint`; `typecheck`; `test:coverage` (≥ 80%); in `apps/mobile`: `npx expo-doctor`, `npx expo export --platform android --output-dir dist`; `pnpm format:check`; manual device check AC-9 on the new dev client (dev; BLOCKED until confirmed → N/A (manual, dev-confirmed)).
**Done when:** all automated checks pass and the dev confirms AC-9 on a device.

## Verification
| Phase | Check | Command | Pass condition |
| --- | --- | --- | --- |
| M1-M3 | Lint | `pnpm --filter @liftlog/mobile lint` | exit 0 |
| M1-M3 | Type check | `pnpm --filter @liftlog/mobile typecheck` | exit 0 |
| M1-M3 | Unit + coverage | `pnpm --filter @liftlog/mobile test:coverage` | all pass; ≥ 80% lines, branches, functions, statements |
| M1-M3 | Bundle | `npx expo export --platform android --output-dir dist` (in `apps/mobile`) | exit 0 |
| M1, M3 | Expo health | `npx expo-doctor` (in `apps/mobile`) | no failed checks |
| M1 | Config plugin | `npx expo config --type public` | google-signin plugin present, package unchanged |
| M1, M3 | Format | `pnpm format:check` | exit 0 |
| M3 | Device flow (AC-9) | dev on the new dev client | BLOCKED until the dev confirms → N/A (manual, dev-confirmed) |
| M1-M3 | Integration / E2E | — | N/A: not set up |

A phase is Tested/Done only when every required check is PASS, or N/A with a reason; BLOCKED is not enough.

## Dev runbook (Google Cloud and builds)
Dev actions, not agent steps.
1. **OAuth consent screen** (Google Cloud project of the app): External; app name "Lift Log"; scopes `openid`, `email`, `profile`; while in Testing only listed test users can sign in, so add your accounts, and publish before a wider release (check the console's current requirements).
2. **Web client** (type "Web application", no redirect URIs needed): its client ID goes to the API `GOOGLE_CLIENT_IDS` and to mobile `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
3. **Android clients** (type "Android", package `com.khucthienphuc.liftlog`), one per signing certificate SHA-1: Play App Signing key (Play Console > App integrity); EAS upload key `liftlog-play-upload` (`eas credentials`); the key that signs the development build (often the same EAS keystore; if its SHA-1 equals the upload key, one client covers both). No client ID from these goes into the app.
4. **Dev client**: after M1, `eas build -p android --profile development`, install, start Metro with `pnpm --filter @liftlog/mobile start:dev-client`. Expo Go cannot run Google sign-in.
5. **Local API from the device**: `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000` (emulator) or the PC's LAN IP (phone); the API plan runbook covers its `.env` and migrations.
6. A `DEVELOPER_ERROR` from google-signin almost always means a package/SHA-1 mismatch or a missing Web client ID.

## Edge cases & risks
- **EAS builds do not read the gitignored `.env`**: values come from `eas.json` `env`; a missing value fails at start with the FR-7 error text, which the dev sees on the first preview build.
- **Stale snapshot offline**: a session revoked elsewhere (logout-all, delete on another device) still shows signed in until the next successful `GET /me` returns 401. Accepted with MQ-2.
- **SHA-1 mismatch per build type** (Play signing vs upload vs dev keystore) breaks sign-in only on that build.
- **Expo Go** stops working for the sign-in path; other screens may still load but the native module is missing.
- **Library major changes**: google-signin v17 API details are confirmed in M1 before code; if the free API differs from this plan, stop and report.
- **SecureStore limits**: values are small strings; the cached user JSON stays well below the size warning; storage can be wiped on reinstall (token lost → Login).
- **401 races**: two requests failing at once must clear storage once (reducer idempotent).
- **Deleted account on another device**: the next call gets 401 and returns to Login.

## Rollback
Revert the branch commits and rebuild the dev client without the native module. No data migration on the device (secure-store keys are simply ignored by older builds).

## Decisions for ADR
- **Native Google Sign-In on the device, ID token verified by the API (no browser OAuth redirect)**: uses the Android account picker; ties sign-in to package + SHA-1 registration.
- **Guest mode is device-only; Google accounts get server sessions**: guest data never reaches the server until a later sync/merge plan.
- **Session token and guest flag in `expo-secure-store`**: encrypted at rest via Android Keystore; sets where credentials live on the device.
- **Offline-tolerant session: the cached user snapshot keeps the app signed in; only an API 401 signs out; local sign-out never waits for the server**: fits the local-first direction; a revoked session is noticed at the next successful call.
- **State-based screen switch, no router (for now)**: routing library deferred to the first plan that needs real navigation.

## Open questions
No open question blocks this plan.

Closed (dev, 2026-12-23): MQ-1 (folders `src/api`, `src/auth`), MQ-2 (offline start shows the cached user snapshot and stays signed in; only a real 401 signs out; `GET /me` retried when online), MQ-3 (sign out clears locally even if the server call fails), MQ-4 (guest Home shows only "Sign in with Google"; on success the guest flag is removed; merge in the later sync plan), MQ-5 (`env` per build profile in `eas.json`, public values only), MQ-6 (retry `GET /me` when `AppState` becomes `active` and after any other API call succeeds; no `@react-native-community/netinfo`).
- **Outside these plans**: Google Play's account-deletion web URL requirement, Data safety form and privacy policy (own ticket).
