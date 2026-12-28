import { AppState } from 'react-native';

import { deleteMe, getMe, loginWithGoogle, logout, logoutAll } from '../api/auth/auth';
import { ApiError, subscribeToApi } from '../api/client';
import { toUserSnapshot, type UserSnapshot } from '../api/auth/auth.schemas';
import type { AuthEvent } from '../utils/authState';
import * as google from './googleSignIn';
import * as storage from './storage';

/** What a screen can ask for. */
export interface AuthActions {
  /**
   * Stores the guest flag and enters guest mode.
   *
   * @throws When secure storage cannot be written.
   */
  continueAsGuest: () => Promise<void>;
  /**
   * Signs in with Google. Resolves without a change when the user cancels.
   *
   * @throws `GoogleSignInFailure`, `ApiError`, `NetworkError`, or a storage error.
   */
  signInWithGoogle: () => Promise<void>;
  /** Signs out. The local session is cleared even when the server call fails. */
  signOut: () => Promise<void>;
  /** Signs out of all devices. The local session is cleared even when the server call fails. */
  signOutEverywhere: () => Promise<void>;
  /**
   * Deletes the account, then clears the local session and revokes Google access.
   *
   * @throws `ApiError` or `NetworkError` from the delete, or from `GET /me` when no email is
   * cached; the user then stays signed in (except on a 401).
   */
  deleteAccount: () => Promise<void>;
}

/** The session logic behind the provider. */
export interface SessionController extends AuthActions {
  /**
   * Restores the session from storage and starts watching the API and the app state.
   *
   * @returns A function that stops watching.
   */
  start: () => () => void;
}

/**
 * Creates the session logic. It holds the current token in memory and reports every change
 * through `dispatch`.
 *
 * @param dispatch - Receives the auth events.
 * @returns The controller.
 */
export function createSessionController(dispatch: (event: AuthEvent) => void): SessionController {
  let token: string | null = null;
  let user: UserSnapshot | null = null;
  /** The last `GET /me` got no answer: try again at the next chance. */
  let refreshPending = false;
  let refreshing = false;
  /** A sign-out or delete call is running, so the session must not be checked. */
  let ending = false;
  let writes: Promise<unknown> = Promise.resolve();

  /** Runs storage writes one after another, so a slow write cannot undo a later clear. */
  function write(operation: () => Promise<void>): Promise<void> {
    const result = writes.then(operation);
    writes = result.catch(() => undefined);
    return result;
  }

  /**
   * Clears the session of `endedToken`. Does nothing when that session is already over, so
   * several 401 responses clear only once.
   */
  async function endSession(endedToken: string, signOutOfGoogle = true): Promise<void> {
    if (token !== endedToken) return;
    token = null;
    user = null;
    refreshPending = false;
    // A failed delete is not retried. After a sign-out that never reached the server, the stored
    // token may still be valid, so the next start can restore that session. Accepted as very
    // rare: the user can sign out again.
    await write(storage.clearSession).catch(() => undefined);
    dispatch({ type: 'signedOut' });
    if (signOutOfGoogle) await google.signOut();
  }

  /** Checks the session with `GET /me` and refreshes the cached user. */
  async function refresh(): Promise<void> {
    const current = token;
    if (current === null || refreshing || ending) return;
    refreshing = true;
    refreshPending = false;
    try {
      const snapshot = toUserSnapshot(await getMe(current));
      if (token !== current) return;
      user = snapshot;
      dispatch({ type: 'userRefreshed', user: snapshot });
      await write(async () => {
        if (token === current) await storage.setSession(current, snapshot);
      });
    } catch {
      // Only a 401 signs out, and the API listener has already handled it (token is then null).
      if (token === current) refreshPending = true;
    } finally {
      refreshing = false;
    }
  }

  function retryRefresh(): void {
    if (refreshPending) void refresh();
  }

  async function restore(): Promise<void> {
    try {
      const stored = await storage.getToken();
      if (stored !== null) {
        user = await storage.getUser();
        token = stored;
        dispatch({ type: 'signedIn', user });
        await refresh();
        return;
      }
      dispatch({ type: (await storage.getGuest()) ? 'guest' : 'signedOut' });
    } catch {
      // Unreadable storage: show Login, and leave what is stored for the next start.
      dispatch({ type: 'signedOut' });
    }
  }

  /** Signs out after a server call whose failure does not matter. */
  async function endWith(call: (currentToken: string) => Promise<void>): Promise<void> {
    const current = token;
    if (current === null) return;
    ending = true;
    try {
      await call(current);
    } catch {
      // The server session then ends by idle timeout.
    } finally {
      ending = false;
    }
    await endSession(current);
  }

  return {
    start() {
      const unsubscribe = subscribeToApi({
        onSuccess: retryRefresh,
        onUnauthorized: (rejected) => void endSession(rejected),
      });
      const appState = AppState.addEventListener('change', (next) => {
        if (next === 'active') retryRefresh();
      });
      void restore();
      return () => {
        unsubscribe();
        appState.remove();
      };
    },

    async continueAsGuest() {
      await write(storage.setGuest);
      dispatch({ type: 'guest' });
    },

    async signInWithGoogle() {
      const result = await google.signIn();
      if (result.type === 'cancelled') return;
      let session;
      try {
        session = await loginWithGoogle(result.idToken);
      } catch (error) {
        // Forget the rejected account, or the next attempt would silently pick it again.
        if (error instanceof ApiError && error.status === 401) await google.signOut();
        throw error;
      }
      const snapshot = toUserSnapshot(session.user);
      try {
        await write(async () => {
          await storage.setSession(session.token, snapshot);
          await storage.clearGuest();
        });
      } catch (error) {
        await write(storage.clearSession).catch(() => undefined);
        throw error;
      }
      token = session.token;
      user = snapshot;
      refreshPending = false;
      dispatch({ type: 'signedIn', user: snapshot });
    },

    signOut: () => endWith(logout),

    signOutEverywhere: () => endWith(logoutAll),

    async deleteAccount() {
      const current = token;
      if (current === null) return;
      let email = user?.email;
      ending = true;
      try {
        // Revoking Google access needs the email, which cannot be read once the account is gone.
        email ??= (await getMe(current)).email;
        await deleteMe(current);
      } finally {
        ending = false;
      }
      await endSession(current, false);
      await google.revokeAccess(email);
    },
  };
}
