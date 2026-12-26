import { Writable } from 'node:stream';
import { buildApp, type AppDeps } from '../app.js';
import { DEFAULT_CONFIG } from '../config.js';
import type { SessionRepository, NewSession } from '../db/repositories/sessions.js';
import type { UserRepository } from '../db/repositories/users.js';
import { AppError } from '../errors/index.js';
import { hashToken } from '../lib/token.js';
import type { GoogleClaims } from '../services/google.js';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const ID_TOKEN = 'SECRET-ID-TOKEN';

/** In-memory sessions, so revocation is observable through later requests. */
function fakeSessions() {
  const rows = new Map<string, NewSession & { id: string }>();
  const remove = (matches: (row: NewSession & { id: string }) => boolean) => {
    for (const [id, row] of rows) if (matches(row)) rows.delete(id);
  };
  let next = 0;
  const repository: SessionRepository = {
    insert: async (session) => {
      const id = `session-${++next}`;
      rows.set(id, { ...session, id });
    },
    findByTokenHash: async (hash) => {
      const row = [...rows.values()].find((session) => session.tokenHash.equals(hash));
      return row && { ...row };
    },
    touch: async () => undefined,
    deleteById: async (id) => remove((row) => row.id === id),
    deleteAllForUser: async (userId) => remove((row) => row.userId === userId),
    deleteExpiredForUser: async (userId, now) =>
      remove((row) => row.userId === userId && row.expiresAt <= now),
  };
  return { repository, rows };
}

/** Users keyed by Google subject. */
function fakeUsers(): UserRepository {
  const ids = new Map<string, string>();
  const userId = (subject: string) => `00000000-0000-7000-8000-${subject.padStart(12, '0')}`;
  return {
    findIdentity: async ({ subject }) =>
      ids.has(subject) ? { id: `identity-${subject}`, userId: ids.get(subject)! } : undefined,
    createWithIdentity: async ({ subject }) => {
      ids.set(subject, userId(subject));
      return userId(subject);
    },
    recordLogin: async () => undefined,
    findById: async (id) => ({
      id,
      email: 'a@example.com',
      displayName: 'Ann',
      avatarUrl: null,
      createdAt: NOW,
      providers: ['google'],
    }),
    deleteById: async () => undefined,
  };
}

/** The ID token names the subject, after a `:`. */
const claimsOf = (idToken: string): GoogleClaims => ({
  subject: idToken.split(':')[1] ?? '1',
  email: 'a@example.com',
  emailVerified: true,
  name: 'Ann',
  picture: null,
});

function setup(overrides: Partial<AppDeps> = {}) {
  let logs = '';
  const logStream = new Writable({
    write(chunk, _encoding, callback) {
      logs += String(chunk);
      callback();
    },
  });
  const sessions = fakeSessions();
  const app = buildApp(
    {
      ...DEFAULT_CONFIG,
      nodeEnv: 'test',
      logLevel: 'trace',
      databaseUrl: 'postgres://user:pass@db.invalid:5432/test',
      googleClientIds: ['client-id'],
    },
    {
      db: { db: {} as AppDeps['db']['db'], close: async () => undefined },
      repos: { sessions: sessions.repository, users: fakeUsers() },
      verifyGoogleIdToken: async (idToken) => claimsOf(idToken),
      now: () => NOW,
      logStream,
      ...overrides,
    },
  );
  const login = (idToken: string = ID_TOKEN) =>
    app.inject({
      method: 'POST',
      url: '/auth/google',
      headers: { 'user-agent': 'test-agent' },
      payload: { idToken },
    });
  const signIn = async (subject: string) => String((await login(`x:${subject}`)).json().token);
  const call = (method: 'GET' | 'POST' | 'DELETE', url: string, token: string) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${token}` } });
  return { app, login, signIn, call, sessions, logs: () => logs };
}

describe('POST /auth/google', () => {
  it('returns a token, its expiry and the user, and must not be cached', async () => {
    const { app, login, sessions, logs } = setup();

    const response = await login();
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.json();
    expect(body).toEqual({
      token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      expiresAt: '2027-03-24T10:00:00.000Z',
      user: {
        id: '00000000-0000-7000-8000-000000000001',
        email: 'a@example.com',
        displayName: 'Ann',
        avatarUrl: null,
        providers: ['google'],
        createdAt: NOW.toISOString(),
      },
    });
    const [stored] = [...sessions.rows.values()];
    expect(stored).toMatchObject({ userAgent: 'test-agent', tokenHash: hashToken(body.token) });
    // AC-11
    expect(logs()).toContain('/auth/google');
    expect(logs()).not.toContain(ID_TOKEN);
    expect(logs()).not.toContain(body.token);
    expect(logs()).not.toContain(hashToken(body.token).toString('hex'));
    expect(logs()).not.toContain(hashToken(body.token).toString('base64'));
  });

  it.each([
    ['no body', undefined],
    ['no idToken', '{}'],
    ['an empty idToken', '{"idToken":""}'],
    ['a number', '{"idToken":1}'],
    ['a too long idToken', JSON.stringify({ idToken: ID_TOKEN.repeat(300) })],
  ])('answers 400 VALIDATION_ERROR for %s, without logging it', async (_label, payload) => {
    const { app, logs } = setup();

    const response = await app.inject({
      method: 'POST',
      url: '/auth/google',
      headers: payload === undefined ? {} : { 'content-type': 'application/json' },
      payload,
    });
    await app.close();

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('VALIDATION_ERROR');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(logs()).not.toContain(ID_TOKEN);
  });

  it.each([
    ['cut off', `{"idToken":"${ID_TOKEN}`],
    ['not JSON at all', ID_TOKEN],
  ])('answers 400 for a body that is %s, without logging it', async (_label, payload) => {
    const { app, logs } = setup();

    const response = await app.inject({
      method: 'POST',
      url: '/auth/google',
      headers: { 'content-type': 'application/json' },
      payload,
    });
    await app.close();

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('BAD_REQUEST');
    expect(logs()).not.toContain('SECRET');
  });

  it.each([
    [401, 'GOOGLE_TOKEN_INVALID'],
    [503, 'UPSTREAM_UNAVAILABLE'],
  ] as const)('answers %i %s from the verifier', async (statusCode, code) => {
    const { app, login, logs } = setup({
      verifyGoogleIdToken: async () => {
        throw new AppError(statusCode, code, 'failed');
      },
    });

    const response = await login();
    await app.close();

    expect(response.statusCode).toBe(statusCode);
    expect(response.json().code).toBe(code);
    expect(logs()).not.toContain(ID_TOKEN);
  });

  it('logs why Google was unavailable, but never sends it', async () => {
    const { app, login, logs } = setup({
      verifyGoogleIdToken: async () => {
        throw new AppError(503, 'UPSTREAM_UNAVAILABLE', 'failed', {
          cause: new Error('getaddrinfo ENOTFOUND www.googleapis.com'),
        });
      },
    });

    const response = await login();
    await app.close();

    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('ENOTFOUND');
    expect(logs()).toContain('getaddrinfo ENOTFOUND www.googleapis.com');
  });

  it('answers 401 EMAIL_NOT_VERIFIED', async () => {
    const { app, login, logs } = setup({
      verifyGoogleIdToken: async (idToken) => ({ ...claimsOf(idToken), emailVerified: false }),
    });

    const response = await login();
    await app.close();

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('EMAIL_NOT_VERIFIED');
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(logs()).not.toContain(ID_TOKEN);
  });
});

describe('logout', () => {
  it('ends only the current session', async () => {
    const { app, signIn, call } = setup();
    const first = await signIn('1');
    const second = await signIn('1');

    const response = await call('POST', '/auth/logout', first);

    expect(response.statusCode).toBe(204);
    expect(response.headers['cache-control']).toBe('no-store');
    expect((await call('GET', '/me', first)).json().code).toBe('UNAUTHENTICATED');
    expect((await call('GET', '/me', second)).statusCode).toBe(200);
    await app.close();
  });

  it('logout-all ends every session of the user and no one else', async () => {
    const { app, signIn, call } = setup();
    const first = await signIn('1');
    const second = await signIn('1');
    const other = await signIn('2');

    const response = await call('POST', '/auth/logout-all', first);

    expect(response.statusCode).toBe(204);
    expect(response.headers['cache-control']).toBe('no-store');
    expect((await call('GET', '/me', first)).statusCode).toBe(401);
    expect((await call('GET', '/me', second)).statusCode).toBe(401);
    expect((await call('GET', '/me', other)).statusCode).toBe(200);
    await app.close();
  });

  it.each(['/auth/logout', '/auth/logout-all'])('%s requires a session', async (url) => {
    const { app, call } = setup();

    const response = await call('POST', url, 'a'.repeat(43));
    await app.close();

    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('UNAUTHENTICATED');
    expect(response.headers['www-authenticate']).toBe('Bearer');
  });
});
