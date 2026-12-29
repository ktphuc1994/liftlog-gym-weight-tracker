import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { ApiError, NetworkError } from '../api/client';
import { useAuth, type AuthContextValue } from '../auth/AuthContext';
import type { AuthState } from '../utils/authState';
import { ERROR_MESSAGES } from '../utils/errorMessages';
import { HomeScreen } from './HomeScreen';

jest.mock('../auth/AuthContext', () => ({ useAuth: jest.fn() }));

const actions = {
  signInWithGoogle: jest.fn<Promise<void>, []>(),
  signOut: jest.fn<Promise<void>, []>(),
  signOutEverywhere: jest.fn<Promise<void>, []>(),
  deleteAccount: jest.fn<Promise<void>, []>(),
};

const signedIn: AuthState = {
  status: 'signedIn',
  user: { id: 'u1', email: 'a@b.c', displayName: 'Ann', avatarUrl: null },
};

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.press(button(name));

async function renderHome(state: AuthState = signedIn) {
  jest
    .mocked(useAuth)
    .mockReturnValue({ state, ...actions } as Partial<AuthContextValue> as AuthContextValue);
  await render(<HomeScreen />);
}

/** Presses the button with this label in the last dialog. */
async function answerDialog(label: string) {
  const buttons = jest.mocked(Alert.alert).mock.lastCall?.[2];
  const chosen = buttons?.find((item) => item.text === label);
  expect(chosen).toBeDefined();
  await act(async () => chosen?.onPress?.());
}

beforeEach(() => {
  Object.values(actions).forEach((action) => action.mockResolvedValue(undefined));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

describe('HomeScreen signed in', () => {
  it('shows the user and the account actions', async () => {
    await renderHome();

    expect(screen.getByText('Ann')).toBeTruthy();
    expect(button('Sign out')).toBeEnabled();
    expect(button('Sign out of all devices')).toBeEnabled();
    expect(button('Delete account')).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).toBeNull();
  });

  it.each([
    ['Sign out', 'signOut'],
    ['Sign out of all devices', 'signOutEverywhere'],
  ] as const)('%s runs the action, others disabled meanwhile', async (name, action) => {
    let finish = () => {};
    actions[action].mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await renderHome();

    await press(name);

    expect(actions[action]).toHaveBeenCalledTimes(1);
    expect(button('Signing out…')).toBeDisabled();
    expect(button('Delete account')).toBeDisabled();
    await act(async () => finish());
    expect(button(name)).toBeEnabled();
  });

  it.each(['Sign out', 'Sign out of all devices'])(
    'shows an error when %s throws',
    async (name) => {
      actions.signOut.mockRejectedValue(new Error('boom'));
      actions.signOutEverywhere.mockRejectedValue(new Error('boom'));
      await renderHome();

      await press(name);

      expect(screen.getByText(ERROR_MESSAGES.generic)).toBeTruthy();
    },
  );

  it('asks for confirmation and deletes on Delete', async () => {
    let finish = () => {};
    actions.deleteAccount.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await renderHome();

    await press('Delete account');
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(actions.deleteAccount).not.toHaveBeenCalled();

    await answerDialog('Delete');

    expect(actions.deleteAccount).toHaveBeenCalledTimes(1);
    expect(button('Deleting account…')).toBeDisabled();
    expect(button('Sign out')).toBeDisabled();
    expect(button('Sign out of all devices')).toBeDisabled();
    await act(async () => finish());
    expect(button('Delete account')).toBeEnabled();
  });

  it('does nothing on Cancel', async () => {
    await renderHome();
    await press('Delete account');

    await answerDialog('Cancel');

    expect(actions.deleteAccount).not.toHaveBeenCalled();
    expect(button('Delete account')).toBeEnabled();
  });

  it.each([
    [new NetworkError(), ERROR_MESSAGES.network],
    [new ApiError(500, 'INTERNAL_ERROR', 'x'), ERROR_MESSAGES.deleteFailed],
  ])('shows an error when the delete fails with %p', async (failure, message) => {
    actions.deleteAccount.mockRejectedValue(failure);
    await renderHome();
    await press('Delete account');

    await answerDialog('Delete');

    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('alert')).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(button('Delete account')).toBeEnabled();
  });
});

describe('HomeScreen as guest', () => {
  it('shows Guest and only the Google button', async () => {
    await renderHome({ status: 'guest' });

    expect(screen.getByText('Guest')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(button('Sign in with Google')).toBeEnabled();
  });

  it('signs in with Google, disabled while running', async () => {
    let finish = () => {};
    actions.signInWithGoogle.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await renderHome({ status: 'guest' });

    await press('Sign in with Google');

    expect(actions.signInWithGoogle).toHaveBeenCalledTimes(1);
    expect(button('Signing in…')).toBeDisabled();
    await act(async () => finish());
    expect(button('Sign in with Google')).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the sign-in error', async () => {
    actions.signInWithGoogle.mockRejectedValue(new ApiError(401, 'EMAIL_NOT_VERIFIED', 'x'));
    await renderHome({ status: 'guest' });

    await press('Sign in with Google');

    expect(screen.getByRole('alert')).toHaveTextContent(ERROR_MESSAGES.emailNotVerified);
    expect(screen.getByRole('alert')).toHaveProp('accessibilityLiveRegion', 'polite');
  });
});
