import { act, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import { apiRequest } from '../api/client';

import {
  TOKEN,
  fresh,
  freshDto,
  fake,
  setupFakes,
  type Route,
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

  /** Holds back the answer of a call until `respond` is called. */
  function holdBack(key: string): (route: Route) => Promise<void> {
    let resolve: (route: Route) => void = () => {};
    fake.routes[key] = new Promise<Route>((done) => (resolve = done));
    return (route) => act(async () => resolve(route));
  }

  it.each([
    ['a success', { status: 200, body: freshDto }],
    ['no network', 'offline' as const],
  ])('ignores a GET /me that ends with %s after the sign-out', async (_label, route) => {
    storeSession();
    const respond = holdBack('GET /me');
    const rendered = await renderAuth();
    await waitFor(() => expect(meCalls()).toBe(1));

    await act(() => rendered.result.current.signOut());
    await respond(route);
    await act(async () => fake.onAppState('active'));

    expect(rendered.result.current.state).toEqual({ status: 'signedOut' });
    expect(fake.store.size).toBe(0);
    expect(meCalls()).toBe(1);
  });

  it('revokes Google access only after DELETE /me answered', async () => {
    const rendered = await renderSignedIn();
    const respond = holdBack('DELETE /me');
    let deletion: Promise<void> = Promise.resolve();

    await act(async () => {
      deletion = rendered.result.current.deleteAccount();
    });
    expect(fake.calls).toContain('DELETE /me');
    expect(google.revokeAccess).not.toHaveBeenCalled();

    await respond({ status: 204 });
    await act(() => deletion);

    expect(google.revokeAccess).toHaveBeenCalledWith('a@b.c');
  });

  it('signs out without revoking when DELETE /me gets a 401', async () => {
    const rendered = await renderSignedIn();
    fake.routes['DELETE /me'] = { status: 401 };

    await act(async () => {
      await expect(rendered.result.current.deleteAccount()).rejects.toThrow();
    });

    await expectState(rendered, { status: 'signedOut' });
    expect(fake.store.size).toBe(0);
    expect(google.signOut).toHaveBeenCalledTimes(1);
    expect(google.revokeAccess).not.toHaveBeenCalled();
  });

  it('signs out without deleting when GET /me for the email gets a 401', async () => {
    const rendered = await renderWithoutUser();
    fake.routes['GET /me'] = { status: 401 };

    await act(async () => {
      await expect(rendered.result.current.deleteAccount()).rejects.toThrow();
    });

    await expectState(rendered, { status: 'signedOut' });
    expect(fake.calls).not.toContain('DELETE /me');
    expect(fake.store.size).toBe(0);
    expect(google.signOut).toHaveBeenCalledTimes(1);
    expect(google.revokeAccess).not.toHaveBeenCalled();
  });

  it('still revokes when another call gets a 401 while the delete succeeds', async () => {
    const rendered = await renderSignedIn();
    const respond = holdBack('DELETE /me');
    fake.routes['GET /a'] = { status: 401 };
    let deletion: Promise<void> = Promise.resolve();

    await act(async () => {
      deletion = rendered.result.current.deleteAccount();
      await apiRequest('/a', { token: 't' }).catch(() => undefined);
    });
    await expectState(rendered, { status: 'signedOut' });

    await respond({ status: 204 });
    await act(() => deletion);

    expect(google.revokeAccess).toHaveBeenCalledWith('a@b.c');
    expect(fake.store.size).toBe(0);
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
