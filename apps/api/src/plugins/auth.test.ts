import { Writable } from 'node:stream';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { DatabaseError } from 'pg';
import { buildApp } from '../app.js';
import { DEFAULT_CONFIG, type NodeEnv } from '../config.js';
import { createRepositories } from '../db/repositories/index.js';
import { hashToken } from '../lib/token.js';

const NOW = new Date('2026-12-23T10:00:00.000Z');
const TOKEN = 'Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4Zm9vYmFyYmE';

/** A `sessions` row as the driver returns it, in the column order of the lookup query. */
const row = (expiresAt: string) => [
  'session-1',
  'user-1',
  '2026-12-01 10:00:00+00',
  '2026-12-23 09:30:00+00',
  expiresAt,
  '2027-12-01 10:00:00+00',
];
const VALID = row('2027-03-01 10:00:00+00');
const EXPIRED = row('2026-12-23 09:59:59+00');

type Driver = Parameters<typeof drizzle>[0];

/** The real app on a fake database driver, with a guarded route and captured logs. */
function setup(driver: Driver, nodeEnv: NodeEnv = 'test') {
  let logs = '';
  const logStream = new Writable({
    write(chunk, _encoding, callback) {
      logs += String(chunk);
      callback();
    },
  });
  const db = drizzle(driver);
  const app = buildApp(
    {
      ...DEFAULT_CONFIG,
      nodeEnv,
      logLevel: 'trace',
      databaseUrl: 'postgres://user:pass@db.invalid:5432/test',
      googleClientIds: ['client-id'],
    },
    {
      db: { db, close: async () => undefined },
      repos: createRepositories(db),
      verifyGoogleIdToken: jest.fn(),
      now: () => NOW,
      logStream,
    },
  );
  app.register(async (scope) => {
    scope.get('/private', { preHandler: scope.requireAuth }, async (request) => ({
      user: request.user,
      sessionId: request.session?.id,
    }));
    scope.get('/public', async (request) => ({ user: request.user, session: request.session }));
  });
  const get = (authorization?: string) =>
    app.inject({
      method: 'GET',
      url: '/private',
      headers: authorization === undefined ? {} : { authorization },
    });
  return { app, get, logs: () => logs };
}

const driverReturning = (rows: unknown[][]) =>
  jest.fn<Promise<{ rows: unknown[][] }>, [string, unknown[], string]>(async () => ({ rows }));

describe('requireAuth', () => {
  it.each([`Bearer ${TOKEN}`, `bearer ${TOKEN}`])(
    'sets request.user and request.session for "%s"',
    async (header) => {
      const { app, get } = setup(driverReturning([VALID]));

      const response = await get(header);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ user: { id: 'user-1' }, sessionId: 'session-1' });
      await app.close();
    },
  );

  it.each([
    ['no header', undefined],
    ['another scheme', `Basic ${TOKEN}`],
    ['no token', 'Bearer '],
    ['a badly formed token', 'Bearer not-a-token'],
    ['extra text', `Bearer ${TOKEN} more`],
  ])('answers 401 UNAUTHENTICATED without a query for %s', async (_label, header) => {
    const driver = driverReturning([VALID]);
    const { app, get } = setup(driver);

    const response = await get(header);

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(response.json()).toEqual({
      statusCode: 401,
      error: 'Unauthorized',
      message: 'Authentication required',
      code: 'UNAUTHENTICATED',
    });
    expect(driver).not.toHaveBeenCalled();
    await app.close();
  });

  it.each([
    ['an unknown token', [], 'UNAUTHENTICATED'],
    ['an expired session', [EXPIRED], 'SESSION_EXPIRED'],
  ])('answers 401 for %s', async (_label, rows, code) => {
    const { app, get } = setup(driverReturning(rows));

    const response = await get(`Bearer ${TOKEN}`);

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(response.json().code).toBe(code);
    await app.close();
  });

  it('leaves request.user and request.session null on unguarded routes', async () => {
    const { app } = setup(driverReturning([]));

    const response = await app.inject({ method: 'GET', url: '/public' });

    expect(response.json()).toEqual({ user: null, session: null });
    await app.close();
  });

  it.each([[[VALID]], [[EXPIRED]], [[]]])('never logs the token or its hash (%#)', async (rows) => {
    const { app, get, logs } = setup(driverReturning(rows));

    await get(`Bearer ${TOKEN}`);
    await app.close();

    expect(logs()).toContain('/private');
    expect(logs()).not.toContain(TOKEN);
    expect(logs()).not.toContain(hashToken(TOKEN).toString('hex'));
    expect(logs()).not.toContain(hashToken(TOKEN).toString('base64'));
    expect(logs()).not.toContain(JSON.stringify(hashToken(TOKEN).toJSON().data));
  });

  it.each<NodeEnv>(['test', 'production'])(
    'hides values of a failed query from the log and SQL from the response (%s)',
    async (nodeEnv) => {
      const driver = jest.fn(async () => {
        throw Object.assign(new DatabaseError('SECRET-MESSAGE', 1, 'error'), {
          code: '42P01',
          table: 'sessions',
          constraint: 'sessions_token_hash_unique',
          detail: 'SECRET-DETAIL',
        });
      });
      const { app, get, logs } = setup(driver, nodeEnv);

      const response = await get(`Bearer ${TOKEN}`);
      await app.close();

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        statusCode: 500,
        error: 'Internal Server Error',
        message: 'Internal Server Error',
        code: 'INTERNAL_ERROR',
      });
      expect(logs()).toContain('where \\"sessions\\".\\"token_hash\\" = $1');
      expect(logs()).toContain('"code":"42P01"');
      expect(logs()).toContain('"table":"sessions"');
      expect(logs()).toContain('"constraint":"sessions_token_hash_unique"');
      expect(response.body).not.toContain('sessions');
      expect(logs()).not.toContain('SECRET');
      expect(logs()).not.toContain('params');
      expect(logs()).not.toContain(hashToken(TOKEN).toString('hex'));
      expect(logs()).not.toContain(JSON.stringify(hashToken(TOKEN).toJSON().data));
    },
  );
});
