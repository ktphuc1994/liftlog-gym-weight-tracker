import * as SecureStore from 'expo-secure-store';

import {
  clearGuest,
  clearSession,
  getGuest,
  getToken,
  getUser,
  setGuest,
  setSession,
} from './storage';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const store = new Map<string, string>();
const user = { id: 'u1', email: 'a@b.c', displayName: 'Ann', avatarUrl: null };

beforeEach(() => {
  store.clear();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => store.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => {
    store.set(key, value);
  });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => {
    store.delete(key);
  });
});

describe('storage', () => {
  it('stores the token and only the snapshot fields', async () => {
    await setSession('t', { ...user, createdAt: 'x' } as typeof user);

    expect(store.get('liftlog.sessionToken')).toBe('t');
    expect(JSON.parse(store.get('liftlog.user')!)).toEqual(user);
    await expect(getToken()).resolves.toBe('t');
    await expect(getUser()).resolves.toEqual(user);
  });

  it('clears the token and the user', async () => {
    await setSession('t', user);
    await clearSession();

    expect(store.size).toBe(0);
    await expect(getToken()).resolves.toBeNull();
  });

  it.each(['liftlog.sessionToken', 'liftlog.user'])(
    'still deletes the other key, then rejects, when deleting %s fails',
    async (failing) => {
      await setSession('t', user);
      jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => {
        if (key === failing) throw new Error('keystore');
        store.delete(key);
      });

      await expect(clearSession()).rejects.toThrow('keystore');

      expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(2);
      expect([...store.keys()]).toEqual([failing]);
    },
  );

  it.each([
    ['missing', undefined],
    ['not JSON', '{'],
    ['null', 'null'],
    ['a string', '"x"'],
    ['without email', '{"id":"u1"}'],
    ['with a non-string email', '{"id":"u1","email":1,"displayName":null,"avatarUrl":null}'],
    ['with a wrong name type', '{"id":"u1","email":"e","displayName":1,"avatarUrl":null}'],
  ])('returns no user when the snapshot is %s', async (_label, stored) => {
    if (stored !== undefined) store.set('liftlog.user', stored);

    await expect(getUser()).resolves.toBeNull();
  });

  it('drops unknown fields of the stored snapshot', async () => {
    store.set('liftlog.user', JSON.stringify({ ...user, extra: 1 }));

    await expect(getUser()).resolves.toStrictEqual(user);
  });

  it('returns no user when the snapshot cannot be read', async () => {
    jest.mocked(SecureStore.getItemAsync).mockRejectedValue(new Error('decrypt'));

    await expect(getUser()).resolves.toBeNull();
  });

  it('sets and clears the guest flag', async () => {
    await expect(getGuest()).resolves.toBe(false);
    await setGuest();
    await expect(getGuest()).resolves.toBe(true);
    await clearGuest();
    await expect(getGuest()).resolves.toBe(false);
  });
});
