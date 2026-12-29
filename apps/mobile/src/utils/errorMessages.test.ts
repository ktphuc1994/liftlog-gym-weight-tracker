import { ApiError, NetworkError } from '../api/client';
import { GoogleSignInFailure } from '../auth/googleSignIn';
import {
  ERROR_MESSAGES,
  getDeleteAccountErrorMessage,
  getSignInErrorMessage,
} from './errorMessages';

// Only the real `GoogleSignInFailure` class is needed; the native library cannot load in Jest.
jest.mock('react-native-nitro-google-signin', () => ({}));

describe('getSignInErrorMessage', () => {
  it.each([
    [401, 'EMAIL_NOT_VERIFIED', ERROR_MESSAGES.emailNotVerified],
    [401, 'GOOGLE_TOKEN_INVALID', ERROR_MESSAGES.googleTokenInvalid],
    [503, 'UPSTREAM_UNAVAILABLE', ERROR_MESSAGES.upstreamUnavailable],
    [500, 'INTERNAL_ERROR', ERROR_MESSAGES.generic],
  ])('maps %i %s', (status, code, message) => {
    expect(getSignInErrorMessage(new ApiError(status, code, 'server text'))).toBe(message);
  });

  it('maps a network error', () => {
    expect(getSignInErrorMessage(new NetworkError())).toBe(ERROR_MESSAGES.network);
  });

  it('keeps the message of a Google sign-in failure', () => {
    expect(getSignInErrorMessage(new GoogleSignInFailure('Update it.'))).toBe('Update it.');
  });

  it.each([new Error('disk'), 'text', undefined])('is generic for %p', (error) => {
    expect(getSignInErrorMessage(error)).toBe(ERROR_MESSAGES.generic);
  });
});

describe('getDeleteAccountErrorMessage', () => {
  it('maps a network error', () => {
    expect(getDeleteAccountErrorMessage(new NetworkError())).toBe(ERROR_MESSAGES.network);
  });

  it('is the delete message for anything else', () => {
    expect(getDeleteAccountErrorMessage(new ApiError(500, 'INTERNAL_ERROR', 'x'))).toBe(
      ERROR_MESSAGES.deleteFailed,
    );
  });
});
