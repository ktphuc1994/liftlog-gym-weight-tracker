import { ApiError, NetworkError } from '../api/client';

/** User messages of a failed action. */
export const ERROR_MESSAGES = {
  emailNotVerified: 'Verify the email of your Google account, then try again.',
  googleTokenInvalid: 'Google sign-in could not be verified. Try again.',
  upstreamUnavailable: 'Google sign-in is temporarily unavailable. Try again later.',
  network: 'Could not reach the server. Check your connection and try again.',
  deleteFailed: 'Could not delete the account. Try again.',
  generic: 'Something went wrong. Try again.',
} as const;

const SIGN_IN_CODE_MESSAGES = new Map<string, string>([
  ['EMAIL_NOT_VERIFIED', ERROR_MESSAGES.emailNotVerified],
  ['GOOGLE_TOKEN_INVALID', ERROR_MESSAGES.googleTokenInvalid],
  ['UPSTREAM_UNAVAILABLE', ERROR_MESSAGES.upstreamUnavailable],
]);

/**
 * Picks the message of a failed Google sign-in.
 *
 * @param error - What the sign-in threw.
 * @returns The message to show.
 */
export function getSignInErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return ERROR_MESSAGES.network;
  if (error instanceof ApiError) {
    return SIGN_IN_CODE_MESSAGES.get(error.code) ?? ERROR_MESSAGES.generic;
  }
  // Matched by name: importing the class would pull the native Google library into this module.
  // Its message is already meant for the user.
  if (error instanceof Error && error.name === 'GoogleSignInFailure') return error.message;
  return ERROR_MESSAGES.generic;
}

/**
 * Picks the message of a failed account deletion.
 *
 * @param error - What the deletion threw.
 * @returns The message to show.
 */
export function getDeleteAccountErrorMessage(error: unknown): string {
  return error instanceof NetworkError ? ERROR_MESSAGES.network : ERROR_MESSAGES.deleteFailed;
}
