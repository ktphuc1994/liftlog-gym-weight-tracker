import type { UserSnapshot } from '../api/auth/auth.schemas';

/** Who is using the app. `user` is `null` when signed in without a readable cached user. */
export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'guest' }
  | { status: 'signedIn'; user: UserSnapshot | null };

/** What happened. */
export type AuthEvent =
  | { type: 'signedOut' }
  | { type: 'guest' }
  | { type: 'signedIn'; user: UserSnapshot | null }
  | { type: 'userRefreshed'; user: UserSnapshot };

/** State before storage has been read. */
export const initialAuthState: AuthState = { status: 'loading' };

/**
 * Computes the next auth state. An event that does not apply returns the same state object.
 *
 * @param state - Current state.
 * @param event - What happened.
 * @returns The next state.
 */
export function authReducer(state: AuthState, event: AuthEvent): AuthState {
  switch (event.type) {
    case 'signedOut':
      // A guest has no session to end.
      return state.status === 'loading' || state.status === 'signedIn'
        ? { status: 'signedOut' }
        : state;
    case 'guest':
      return state.status === 'loading' || state.status === 'signedOut'
        ? { status: 'guest' }
        : state;
    case 'signedIn':
      return state.status === 'signedIn' ? state : { status: 'signedIn', user: event.user };
    case 'userRefreshed':
      // A late `GET /me` must not sign anyone back in.
      return state.status === 'signedIn' ? { status: 'signedIn', user: event.user } : state;
  }
}
