import { act, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import {
  TOKEN,
  fresh,
  freshDto,
  fake,
  setupFakes,
  storeSession,
  renderAuth,
  expectState,
  meCalls,
} from '../test/authTestHarness';
import * as google from './googleSignIn';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('./googleSignIn', () => ({
  signIn: jest.fn(),
  signOut: jest.fn(),
  revokeAccess: jest.fn(),
}));

setupFakes();

describe('sign out and delete account', () => {
  async function renderSignedIn() {
    storeSession();
    const rendered = await renderAuth();
    await expectState(rendered, { status: 'signedIn', user: fresh });
    return rendered;
  }

  it.each([
    ['signOut', 'POST /auth/logout'],
    ['signOutEverywhere', 'POST /auth/logout-all'],
  ] as const)('%s calls the API and clears', async (action, call) => {
    const rendered = await renderSignedIn();

    await act(() => rendered.result.current[action]());

    expect(fake.calls).toContain(call);
    expect(fake.store.size).toBe(0);
    expect(rendered.result.current.state).toEqual({ status: 'signedOut' });
    expect(google.signOut).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no network', 'offline' as const],
    ['a 401', { status: 401 }],
    ['a server error', { status: 500 }],
  ])('signOut still clears on %s', async (_label, route) => {
    const rendered = await renderSignedIn();
    fake.routes['POST /auth/logout'] = route;

    await act(() => rendered.result.current.signOut());

    expect(fake.store.size).toBe(0);
    expect(rendered.result.current.state).toEqual({ status: 'signedOut' });
    expect(google.signOut).toHaveBeenCalledTimes(1);
  });

  it('clears and signs out of Google even when storage cannot delete', async () => {
    const rendered = await renderSignedIn();
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValue(new Error('keystore'));

    await act(() => rendered.result.current.signOut());

    expect(rendered.result.current.state).toEqual({ status: 'signedOut' });
    expect(google.signOut).toHaveBeenCalled();
  });

  it('does not check the session after a logout while a refresh is pending', async () => {
    storeSession();
    fake.routes['GET /me'] = 'offline';
    const rendered = await renderAuth();
    await waitFor(() => expect(meCalls()).toBe(1));

    await act(() => rendered.result.current.signOut());

    expect(meCalls()).toBe(1);
  });

  it('deletes the account, then clears and revokes Google access', async () => {
    const rendered = await renderSignedIn();

    await act(() => rendered.result.current.deleteAccount());

    expect(fake.calls).toContain('DELETE /me');
    expect(fake.store.size).toBe(0);
    expect(rendered.result.current.state).toEqual({ status: 'signedOut' });
    expect(google.revokeAccess).toHaveBeenCalledWith('a@b.c');
    expect(google.signOut).not.toHaveBeenCalled();
  });

  /** Signed in with a token only: no snapshot is cached and the first `GET /me` got no answer. */
  async function renderWithoutUser() {
    fake.store.set(TOKEN, 't');
    fake.routes['GET /me'] = 'offline';
    const rendered = await renderAuth();
    await waitFor(() => expect(meCalls()).toBe(1));
    return rendered;
  }

  it('gets the email from GET /me before a delete when none is cached', async () => {
    const rendered = await renderWithoutUser();
    fake.routes['GET /me'] = { status: 200, body: freshDto };

    await act(() => rendered.result.current.deleteAccount());

    expect(fake.calls).toEqual(['GET /me', 'GET /me', 'DELETE /me']);
    expect(google.revokeAccess).toHaveBeenCalledWith('a@b.c');
    expect(fake.store.size).toBe(0);
    expect(rendered.result.current.state).toEqual({ status: 'signedOut' });
  });

  it.each([
    ['no network', 'offline' as const],
    ['a server error', { status: 500 }],
  ])('does not delete when GET /me for the email fails with %s', async (_label, route) => {
    const rendered = await renderWithoutUser();
    fake.routes['GET /me'] = route;

    await act(async () => {
      await expect(rendered.result.current.deleteAccount()).rejects.toThrow();
    });

    expect(fake.calls).not.toContain('DELETE /me');
    expect(fake.store.get(TOKEN)).toBe('t');
    expect(rendered.result.current.state.status).toBe('signedIn');
    expect(google.revokeAccess).not.toHaveBeenCalled();
  });

  it.each([
    ['no network', 'offline' as const],
    ['a server error', { status: 500 }],
  ])('stays signed in when delete fails with %s', async (_label, route) => {
    const rendered = await renderSignedIn();
    fake.routes['DELETE /me'] = route;

    await act(async () => {
      await expect(rendered.result.current.deleteAccount()).rejects.toThrow();
    });

    expect(fake.store.get(TOKEN)).toBe('t');
    expect(rendered.result.current.state.status).toBe('signedIn');
    expect(google.revokeAccess).not.toHaveBeenCalled();
  });

  it('does nothing without a session', async () => {
    const rendered = await renderAuth();
    await expectState(rendered, { status: 'signedOut' });

    await act(async () => {
      await rendered.result.current.signOut();
      await rendered.result.current.deleteAccount();
    });

    expect(fake.calls).toEqual([]);
  });
});
