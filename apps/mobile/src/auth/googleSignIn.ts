// The only importer of the Google sign-in library.
import {
  GoogleOneTapSignIn,
  isErrorWithCode,
  isNoSavedCredentialFoundResponse,
  isSuccessResponse,
  statusCodes,
} from 'react-native-nitro-google-signin';

import { getConfig } from '../config';

/** Outcome of a sign-in that did not fail. */
export type GoogleSignInResult = { type: 'success'; idToken: string } | { type: 'cancelled' };

/** A failed sign-in. The message is meant for the user. */
export class GoogleSignInFailure extends Error {
  /** @param message - User message. */
  constructor(message: string) {
    super(message);
    this.name = 'GoogleSignInFailure';
  }
}

/** User messages of a failed sign-in. */
export const GOOGLE_SIGN_IN_MESSAGES = {
  playServices: 'Update Google Play services and try again.',
  notSetUp: 'Sign-in is not set up for this build.',
  failed: 'Sign-in failed. Try again.',
} as const;

let configured = false;

/**
 * Configures the library. Done on the first sign-in, not at import, so that a failure is reported
 * like any other sign-in failure.
 */
function configure(): void {
  if (configured) return;
  GoogleOneTapSignIn.configure({ webClientId: getConfig().googleWebClientId });
  configured = true;
}

function toFailure(error: unknown): GoogleSignInFailure {
  // The library derives `code` from the native error text, so it can be unknown or missing.
  const code = isErrorWithCode(error) ? error.code : undefined;
  if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
    return new GoogleSignInFailure(GOOGLE_SIGN_IN_MESSAGES.playServices);
  }
  if (code === statusCodes.DEVELOPER_ERROR) {
    return new GoogleSignInFailure(GOOGLE_SIGN_IN_MESSAGES.notSetUp);
  }
  return new GoogleSignInFailure(GOOGLE_SIGN_IN_MESSAGES.failed);
}

/**
 * Signs in with a Google account, trying authorized accounts, then all accounts, then the
 * explicit "Sign in with Google" dialog.
 *
 * @returns The ID token, or `cancelled` when the user closed a dialog.
 * @throws {@link GoogleSignInFailure} when no ID token could be obtained.
 */
export async function signIn(): Promise<GoogleSignInResult> {
  try {
    configure();
    await GoogleOneTapSignIn.checkPlayServices();
    let response = await GoogleOneTapSignIn.signIn();
    if (isNoSavedCredentialFoundResponse(response)) {
      response = await GoogleOneTapSignIn.createAccount();
    }
    if (isNoSavedCredentialFoundResponse(response)) {
      response = await GoogleOneTapSignIn.presentExplicitSignIn();
    }
    if (response.type === 'cancelled') return { type: 'cancelled' };
    if (!isSuccessResponse(response) || !response.data.idToken) {
      throw new GoogleSignInFailure(GOOGLE_SIGN_IN_MESSAGES.failed);
    }
    return { type: 'success', idToken: response.data.idToken };
  } catch (error) {
    throw error instanceof GoogleSignInFailure ? error : toFailure(error);
  }
}

/** Clears the library's local sign-in state. A failure is ignored so sign-out is never blocked. */
export async function signOut(): Promise<void> {
  try {
    await GoogleOneTapSignIn.signOut();
  } catch {
    // Ignored on purpose: the app's own session is what signs the user out.
  }
}

/**
 * Disconnects the app from the Google account and removes the library's stored email and profile.
 * A failure (e.g. offline) is ignored so the local clear is never blocked.
 *
 * @param email - Email of the account.
 */
export async function revokeAccess(email: string): Promise<void> {
  try {
    await GoogleOneTapSignIn.revokeAccess(email);
  } catch {
    // Ignored on purpose: the account is already deleted on the server.
  }
}
