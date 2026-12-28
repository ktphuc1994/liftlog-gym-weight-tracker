import { buildApp, type AppDeps } from '../app.js';
import { DEFAULT_CONFIG } from '../config.js';
import type { UserWithProviders } from '../db/repositories/users.js';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const TOKEN = 'a'.repeat(43);
const user: UserWithProviders = {
  id: '00000000-0000-7000-8000-000000000001',
  email: 'a@example.com',
  displayName: null,
  avatarUrl: 'https://example.com/a.png',
  createdAt: NOW,
  providers: ['google'],
};

/** The real app with one session, valid until `expiresAt`, and a stubbed user repository. */
function setup({ expiresAt = new Date('2027-01-01T00:00:00.000Z'), found = true } = {}) {
  const users = {
    findById: jest.fn(async () => (found ? user : undefined)),
    deleteById: jest.fn(async () => undefined),
  };
  const sessions = {
    findByTokenHash: jest.fn(async () => ({
      id: 'session-1',
      userId: user.id,
      createdAt: NOW,
      lastUsedAt: NOW,
      expiresAt,
      absoluteExpiresAt: expiresAt,
    })),
    deleteById: jest.fn(async () => undefined),
  };
  const app = buildApp(
    {
      ...DEFAULT_CONFIG,
      logLevel: 'silent',
      databaseUrl: 'postgres://user:pass@db.invalid:5432/test',
      googleClientIds: ['client-id'],
    },
    {
      db: { db: {} as AppDeps['db']['db'], close: async () => undefined },
      repos: { sessions, users } as unknown as AppDeps['repos'],
      verifyGoogleIdToken: jest.fn(),
      now: () => NOW,
    },
  );
  const call = (method: 'GET' | 'DELETE', authorization: string | undefined = `Bearer ${TOKEN}`) =>
    app.inject({ method, url: '/me', headers: authorization ? { authorization } : {} });
  return { app, call, users };
}

describe('GET /me', () => {
  it('returns the signed-in user, not to be cached', async () => {
    const { app, call, users } = setup();

    const response = await call('GET');
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual({ ...user, createdAt: NOW.toISOString() });
    expect(users.findById).toHaveBeenCalledWith(user.id);
  });

  it('answers 401 when the user no longer exists', async () => {
    const { app, call } = setup({ found: false });

    const response = await call('GET');
    await app.close();

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('UNAUTHENTICATED');
    expect(response.headers['www-authenticate']).toBe('Bearer');
  });
});

describe('DELETE /me', () => {
  it('deletes the signed-in user', async () => {
    const { app, call, users } = setup();

    const response = await call('DELETE');
    await app.close();

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(users.deleteById).toHaveBeenCalledWith(user.id);
  });
});

describe.each(['GET', 'DELETE'] as const)('%s /me without a usable session', (method) => {
  it.each([
    ['no token', '', NOW, 'UNAUTHENTICATED'],
    ['an expired session', `Bearer ${TOKEN}`, NOW, 'SESSION_EXPIRED'],
  ])('answers 401 for %s', async (_label, authorization, expiresAt, code) => {
    const { app, call, users } = setup({ expiresAt });

    const response = await call(method, authorization);
    await app.close();

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe(code);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(users.findById).not.toHaveBeenCalled();
    expect(users.deleteById).not.toHaveBeenCalled();
  });
});
