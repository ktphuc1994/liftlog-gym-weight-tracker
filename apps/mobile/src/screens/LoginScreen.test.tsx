import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ApiError, NetworkError } from '../api/client';
import { useAuth, type AuthContextValue } from '../auth/AuthContext';
import { ERROR_MESSAGES } from '../utils/errorMessages';
import { LoginScreen } from './LoginScreen';

jest.mock('../auth/AuthContext', () => ({ useAuth: jest.fn() }));

const signInWithGoogle = jest.fn<Promise<void>, []>();
const continueAsGuest = jest.fn<Promise<void>, []>();

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.press(button(name));

beforeEach(() => {
  signInWithGoogle.mockResolvedValue(undefined);
  continueAsGuest.mockResolvedValue(undefined);
  jest.mocked(useAuth).mockReturnValue({
    state: { status: 'signedOut' },
    signInWithGoogle,
    continueAsGuest,
  } as Partial<AuthContextValue> as AuthContextValue);
});

/** A failure built like `GoogleSignInFailure`, whose module needs the native library. */
const googleFailure = Object.assign(new Error('Sign-in failed. Try again.'), {
  name: 'GoogleSignInFailure',
});

describe('LoginScreen', () => {
  it('shows both buttons and no error', async () => {
    await render(<LoginScreen />);

    expect(button('Sign in with Google')).toBeEnabled();
    expect(button('Continue as guest')).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('signs in with Google, busy and disabled while running', async () => {
    let finish = () => {};
    signInWithGoogle.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await render(<LoginScreen />);

    await press('Sign in with Google');

    expect(button('Signing in…')).toBeDisabled();
    expect(button('Continue as guest')).toBeDisabled();
    await press('Signing in…');
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);

    await act(async () => finish());

    // A cancelled sign-in resolves the same way: no error text.
    expect(button('Sign in with Google')).toBeEnabled();
    expect(button('Continue as guest')).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('continues as guest, disabled while running', async () => {
    let finish = () => {};
    continueAsGuest.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await render(<LoginScreen />);

    await press('Continue as guest');

    expect(continueAsGuest).toHaveBeenCalledTimes(1);
    expect(button('Sign in with Google')).toBeDisabled();
    expect(button('Continue as guest')).toBeDisabled();
    await act(async () => finish());
    expect(button('Continue as guest')).toBeEnabled();
  });

  it.each([
    [new ApiError(401, 'EMAIL_NOT_VERIFIED', 'x'), ERROR_MESSAGES.emailNotVerified],
    [new ApiError(401, 'GOOGLE_TOKEN_INVALID', 'x'), ERROR_MESSAGES.googleTokenInvalid],
    [new ApiError(503, 'UPSTREAM_UNAVAILABLE', 'x'), ERROR_MESSAGES.upstreamUnavailable],
    [new NetworkError(), ERROR_MESSAGES.network],
    [googleFailure, 'Sign-in failed. Try again.'],
    [new Error('disk'), ERROR_MESSAGES.generic],
  ])('shows the message of %p', async (failure, message) => {
    signInWithGoogle.mockRejectedValue(failure);
    await render(<LoginScreen />);

    await press('Sign in with Google');

    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('alert')).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(button('Sign in with Google')).toBeEnabled();
  });

  it('shows an error when guest mode cannot be stored', async () => {
    continueAsGuest.mockRejectedValue(new Error('keystore'));
    await render(<LoginScreen />);

    await press('Continue as guest');

    expect(screen.getByText(ERROR_MESSAGES.generic)).toBeTruthy();
  });

  it('removes the error on the next attempt', async () => {
    signInWithGoogle.mockRejectedValueOnce(new NetworkError());
    await render(<LoginScreen />);
    await press('Sign in with Google');

    await press('Sign in with Google');

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
