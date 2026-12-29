import type { AuthState } from './authState';

/**
 * Builds the line that says who is using the app.
 *
 * @param state - Auth state of a guest or a signed-in user.
 * @returns "Guest", the display name, the email, or "Signed in" when no user is cached.
 */
export function getIdentityLine(state: AuthState): string {
  if (state.status !== 'signedIn') return 'Guest';
  return state.user?.displayName || state.user?.email || 'Signed in';
}
