import * as SecureStore from 'expo-secure-store';

import { toUserSnapshot, userSnapshotSchema, type UserSnapshot } from '../api/auth/auth.schemas';

const TOKEN_KEY = 'liftlog.sessionToken';
const USER_KEY = 'liftlog.user';
const GUEST_KEY = 'liftlog.guest';

/**
 * Reads the session token.
 *
 * @returns The token, or `null` when there is none.
 * @throws When secure storage cannot be read.
 */
export function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

/**
 * Reads the cached user.
 *
 * @returns The snapshot, or `null` when it is missing, unreadable or corrupt.
 */
export async function getUser(): Promise<UserSnapshot | null> {
  try {
    const stored = await SecureStore.getItemAsync(USER_KEY);
    const value: unknown = stored === null ? null : JSON.parse(stored);
    const result = userSnapshotSchema.safeParse(value);
    return result.success ? result.data : null;
  } catch {
    // The session still counts: `GET /me` rewrites the snapshot.
    return null;
  }
}

/**
 * Stores the session token and the user snapshot.
 *
 * @param token - Session token.
 * @param user - User to cache; only the snapshot fields are stored.
 * @throws When secure storage cannot be written.
 */
export async function setSession(token: string, user: UserSnapshot): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(toUserSnapshot(user)));
}

/**
 * Removes the session token and the user snapshot. Each is tried once, even if the other fails.
 *
 * @throws When either cannot be deleted from secure storage.
 */
export async function clearSession(): Promise<void> {
  const results = await Promise.allSettled([
    SecureStore.deleteItemAsync(TOKEN_KEY),
    SecureStore.deleteItemAsync(USER_KEY),
  ]);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

/**
 * Tells whether the user chose to continue as a guest.
 *
 * @returns `true` when the guest flag is set.
 * @throws When secure storage cannot be read.
 */
export async function getGuest(): Promise<boolean> {
  return (await SecureStore.getItemAsync(GUEST_KEY)) !== null;
}

/** Sets the guest flag. */
export function setGuest(): Promise<void> {
  return SecureStore.setItemAsync(GUEST_KEY, '1');
}

/** Removes the guest flag. */
export function clearGuest(): Promise<void> {
  return SecureStore.deleteItemAsync(GUEST_KEY);
}
