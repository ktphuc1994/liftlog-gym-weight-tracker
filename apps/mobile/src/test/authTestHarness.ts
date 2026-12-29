// Shared setup of the AuthProvider tests: in-memory secure storage, fake API and AppState.
// Each test file declares its own `jest.mock` calls for `expo-secure-store` and `src/auth/googleSignIn`.
import { renderHook, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { AppState, type AppStateStatus } from 'react-native';

import { AuthProvider, useAuth } from '../auth/AuthContext';

export const TOKEN = 'liftlog.sessionToken';
export const USER = 'liftlog.user';
export const GUEST = 'liftlog.guest';
export const cached = { id: 'u1', email: 'a@b.c', displayName: 'Old', avatarUrl: null };
export const fresh = { ...cached, displayName: 'New' };
/** `fresh` as the API returns it. */
export const freshDto = {
  ...fresh,
  providers: ['google'],
  createdAt: '2026-01-01T00:00:00.000Z',
};

/** How the fake API answers; `'offline'` rejects like a lost connection. */
export type Route = { status: number; body?: unknown } | 'offline';

/** State of the fakes, reset before every test. */
export const fake = {
  store: new Map<string, string>(),
  /** Answers by `"METHOD /path"`; anything else gets a 204. */
  routes: {} as Record<string, Route | Promise<Route>>,
  calls: [] as string[],
  onAppState: (_state: AppStateStatus) => {},
  removeAppStateListener: jest.fn(),
};

/** Registers the fakes before every test of the calling file. */
export function setupFakes() {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client-id';
    fake.store.clear();
    fake.calls = [];
    fake.routes = { 'GET /me': { status: 200, body: freshDto } };
    jest
      .mocked(SecureStore.getItemAsync)
      .mockImplementation(async (key) => fake.store.get(key) ?? null);
    jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => {
      fake.store.set(key, value);
    });
    jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => {
      fake.store.delete(key);
    });
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      fake.onAppState = handler;
      return { remove: fake.removeAppStateListener };
    });
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const key = `${init?.method} ${String(url).replace('http://api.test', '')}`;
      fake.calls.push(key);
      // A test holds a response back by giving a promise as the route.
      const route = await (fake.routes[key] ?? { status: 204 });
      if (route === 'offline') throw new TypeError('Network request failed');
      return {
        status: route.status,
        ok: route.status < 300,
        text: async () => (route.body ? JSON.stringify(route.body) : ''),
      } as Response;
    });
  });
}

/** Puts the token `t` and the `cached` user into the fake storage. */
export function storeSession() {
  fake.store.set(TOKEN, 't');
  fake.store.set(USER, JSON.stringify(cached));
}

/** Renders `useAuth` inside a real `AuthProvider`. */
export function renderAuth() {
  return renderHook(() => useAuth(), { wrapper: AuthProvider });
}

export type Rendered = Awaited<ReturnType<typeof renderAuth>>;

/** Waits until the auth state equals `state`. */
export const expectState = (rendered: Rendered, state: object) =>
  waitFor(() => expect(rendered.result.current.state).toEqual(state));

/** Counts the `GET /me` requests sent so far. */
export const meCalls = () => fake.calls.filter((call) => call === 'GET /me').length;
