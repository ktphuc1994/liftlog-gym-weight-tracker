import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import { apiRequest } from '../api/client';
import { useAuth } from './AuthContext';
import {
  TOKEN,
  USER,
  GUEST,
  cached,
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

describe('bootstrap', () => {
  it('is signed out without token and guest flag', async () => {
    const rendered = await renderAuth();

    await expectState(rendered, { status: 'signedOut' });
    expect(fake.calls).toEqual([]);
  });

  it('restores guest mode', async () => {
    fake.store.set(GUEST, '1');

    await expectState(await renderAuth(), { status: 'guest' });
  });

  it('is signed out when storage cannot be read', async () => {
    jest.mocked(SecureStore.getItemAsync).mockRejectedValue(new Error('keystore'));

    await expectState(await renderAuth(), { status: 'signedOut' });
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it('refreshes the cached user from GET /me', async () => {
    storeSession();

    await expectState(await renderAuth(), { status: 'signedIn', user: fresh });
    await waitFor(() => expect(JSON.parse(fake.store.get(USER)!)).toEqual(fresh));
  });

  it.each(['UNAUTHENTICATED', 'SESSION_EXPIRED'])('clears storage on 401 %s', async (code) => {
    storeSession();
    fake.routes['GET /me'] = { status: 401, body: { code } };

    await expectState(await renderAuth(), { status: 'signedOut' });
    expect(fake.store.size).toBe(0);
    expect(google.signOut).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no network', 'offline' as const],
    ['a server error', { status: 500 }],
  ])('stays signed in with the snapshot on %s', async (_label, route) => {
    storeSession();
    fake.routes['GET /me'] = route;

    const rendered = await renderAuth();

    await expectState(rendered, { status: 'signedIn', user: cached });
    expect(fake.store.get(TOKEN)).toBe('t');
  });

  it.each([undefined, '{broken'])(
    'is signed in without a user for the snapshot %p until GET /me works',
    async (snapshot) => {
      fake.store.set(TOKEN, 't');
      if (snapshot) fake.store.set(USER, snapshot);
      fake.routes['GET /me'] = 'offline';

      const rendered = await renderAuth();
      await expectState(rendered, { status: 'signedIn', user: null });

      fake.routes['GET /me'] = { status: 200, body: freshDto };
      await act(async () => fake.onAppState('active'));

      await expectState(rendered, { status: 'signedIn', user: fresh });
    },
  );

  it('stops watching the app state on unmount', async () => {
    const rendered = await renderAuth();
    await rendered.unmount();

    expect(fake.removeAppStateListener).toHaveBeenCalled();
  });
});

describe('retry of GET /me', () => {
  async function renderOffline() {
    storeSession();
    fake.routes['GET /me'] = 'offline';
    const rendered = await renderAuth();
    await waitFor(() => expect(meCalls()).toBe(1));
    fake.routes['GET /me'] = { status: 200, body: freshDto };
    return rendered;
  }

  it('happens when the app returns to the foreground', async () => {
    const rendered = await renderOffline();

    await act(async () => fake.onAppState('background'));
    expect(meCalls()).toBe(1);
    await act(async () => fake.onAppState('active'));

    await expectState(rendered, { status: 'signedIn', user: fresh });
    await act(async () => fake.onAppState('active'));
    expect(meCalls()).toBe(2);
  });

  it('happens after another successful call', async () => {
    const rendered = await renderOffline();

    await act(async () => {
      await apiRequest('/other', { token: 't' });
    });

    await expectState(rendered, { status: 'signedIn', user: fresh });
    expect(meCalls()).toBe(2);
  });

  it('signs out when the retry gets a 401', async () => {
    const rendered = await renderOffline();
    fake.routes['GET /me'] = { status: 401 };

    await act(async () => fake.onAppState('active'));

    await expectState(rendered, { status: 'signedOut' });
    expect(fake.store.size).toBe(0);
  });
});

describe('401 from any call', () => {
  it('clears storage once when two calls fail together', async () => {
    storeSession();
    const rendered = await renderAuth();
    await expectState(rendered, { status: 'signedIn', user: fresh });
    fake.routes['GET /a'] = { status: 401 };

    await act(async () => {
      await Promise.allSettled([
        apiRequest('/a', { token: 't' }),
        apiRequest('/a', { token: 't' }),
      ]);
    });

    await expectState(rendered, { status: 'signedOut' });
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(2);
    expect(google.signOut).toHaveBeenCalledTimes(1);
  });

  it('ignores a 401 of an older token', async () => {
    storeSession();
    const rendered = await renderAuth();
    await expectState(rendered, { status: 'signedIn', user: fresh });
    fake.routes['GET /a'] = { status: 401 };

    await act(async () => {
      await apiRequest('/a', { token: 'old' }).catch(() => undefined);
    });

    expect(rendered.result.current.state.status).toBe('signedIn');
    expect(fake.store.get(TOKEN)).toBe('t');
  });
});

describe('guest and Google sign-in', () => {
  const login = { token: 'new', expiresAt: '2026-02-01T00:00:00.000Z', user: freshDto };

  beforeEach(() => {
    jest.mocked(google.signIn).mockResolvedValue({ type: 'success', idToken: 'id-token' });
    fake.routes['POST /auth/google'] = { status: 200, body: login };
  });

  it('stores the guest flag', async () => {
    const rendered = await renderAuth();
    await expectState(rendered, { status: 'signedOut' });

    await act(() => rendered.result.current.continueAsGuest());

    await expectState(rendered, { status: 'guest' });
    expect(fake.store.get(GUEST)).toBe('1');
  });

  it('signs a guest in and removes the guest flag', async () => {
    fake.store.set(GUEST, '1');
    const rendered = await renderAuth();
    await expectState(rendered, { status: 'guest' });

    await act(() => rendered.result.current.signInWithGoogle());

    await expectState(rendered, { status: 'signedIn', user: fresh });
    expect(fake.store.has(GUEST)).toBe(false);
    expect(fake.store.get(TOKEN)).toBe('new');
    expect(JSON.parse(fake.store.get(USER)!)).toEqual(fresh);
  });

  it('changes nothing when the user cancels', async () => {
    jest.mocked(google.signIn).mockResolvedValue({ type: 'cancelled' });
    const rendered = await renderAuth();

    await act(() => rendered.result.current.signInWithGoogle());

    await expectState(rendered, { status: 'signedOut' });
    expect(fake.calls).toEqual([]);
    expect(fake.store.size).toBe(0);
  });

  it.each([
    ['401', { status: 401, body: { code: 'EMAIL_NOT_VERIFIED' } }, 1],
    ['503', { status: 503, body: { code: 'UPSTREAM_UNAVAILABLE' } }, 0],
    ['no network', 'offline' as const, 0],
  ])('stores nothing when the API fails with %s', async (_label, route, googleSignOuts) => {
    fake.routes['POST /auth/google'] = route;
    const rendered = await renderAuth();
    await expectState(rendered, { status: 'signedOut' });

    await act(async () => {
      await expect(rendered.result.current.signInWithGoogle()).rejects.toThrow();
    });

    expect(fake.store.size).toBe(0);
    expect(google.signOut).toHaveBeenCalledTimes(googleSignOuts);
    expect(rendered.result.current.state).toEqual({ status: 'signedOut' });
  });

  it('removes a half-stored session when storage fails', async () => {
    const rendered = await renderAuth();
    await expectState(rendered, { status: 'signedOut' });
    jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => {
      if (key === USER) throw new Error('disk');
      fake.store.set(key, value);
    });

    await act(async () => {
      await expect(rendered.result.current.signInWithGoogle()).rejects.toThrow('disk');
    });

    expect(fake.store.size).toBe(0);
    expect(rendered.result.current.state).toEqual({ status: 'signedOut' });
  });
});

describe('useAuth', () => {
  it('throws outside the provider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(renderHook(() => useAuth())).rejects.toThrow('inside AuthProvider');
  });
});
