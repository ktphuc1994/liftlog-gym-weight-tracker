import { deleteMe, getMe, loginWithGoogle, logout, logoutAll } from './auth';
import { apiRequest } from '../client';

jest.mock('../client', () => ({
  ...jest.requireActual('../client'),
  apiRequest: jest.fn(),
}));

const request = jest.mocked(apiRequest);
const user = {
  id: 'u1',
  email: 'a@b.c',
  displayName: null,
  avatarUrl: null,
  providers: ['google'],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const expiresAt = '2026-02-01T00:00:00.000Z';

describe('auth API', () => {
  it('posts the ID token and returns the session', async () => {
    const session = { token: 't', expiresAt, user };
    request.mockResolvedValue(session);

    await expect(loginWithGoogle('id-token')).resolves.toEqual(session);
    expect(request).toHaveBeenCalledWith('/auth/google', {
      method: 'POST',
      body: { idToken: 'id-token' },
    });
  });

  it.each([
    undefined,
    {},
    { expiresAt, user },
    { token: '', expiresAt, user },
    { token: 't', user },
    { token: 't', expiresAt: 'tomorrow', user },
    { token: 't', expiresAt, user: { id: 1 } },
    { token: 't', expiresAt, user: { ...user, email: 1 } },
  ])('rejects the login response %p', async (response) => {
    request.mockResolvedValue(response);

    await expect(loginWithGoogle('id-token')).rejects.toMatchObject({
      status: 200,
      code: 'HTTP_ERROR',
      message: 'Unexpected response',
    });
  });

  it('drops unknown fields of the login response', async () => {
    request.mockResolvedValue({ token: 't', expiresAt, extra: 1, user: { ...user, extra: 2 } });

    await expect(loginWithGoogle('id-token')).resolves.toStrictEqual({
      token: 't',
      expiresAt,
      user,
    });
  });

  it.each([
    ['logout', logout, '/auth/logout', 'POST'],
    ['logoutAll', logoutAll, '/auth/logout-all', 'POST'],
    ['deleteMe', deleteMe, '/me', 'DELETE'],
  ])('%s calls its endpoint without a body', async (_name, call, path, method) => {
    await call('t');

    expect(request).toHaveBeenCalledWith(path, { method, token: 't' });
  });

  it('gets the current user', async () => {
    request.mockResolvedValue(user);

    await expect(getMe('t')).resolves.toEqual(user);
    expect(request).toHaveBeenCalledWith('/me', { token: 't' });
  });

  it.each([
    undefined,
    { ...user, email: 1 },
    { ...user, displayName: undefined },
    { ...user, providers: [1] },
    { ...user, createdAt: 'yesterday' },
  ])('rejects the user response %p', async (response) => {
    request.mockResolvedValue(response);

    await expect(getMe('t')).rejects.toMatchObject({
      status: 200,
      code: 'HTTP_ERROR',
      message: 'Unexpected response',
    });
  });

  it('accepts a provider it does not know', async () => {
    request.mockResolvedValue({ ...user, providers: ['google', 'apple'] });

    await expect(getMe('t')).resolves.toEqual({ ...user, providers: ['google', 'apple'] });
  });

  it('drops unknown fields of the user response', async () => {
    request.mockResolvedValue({ ...user, extra: 1 });

    await expect(getMe('t')).resolves.toStrictEqual(user);
  });
});
