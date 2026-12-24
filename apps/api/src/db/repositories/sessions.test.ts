import { drizzle } from 'drizzle-orm/pg-proxy';
import { DbError } from '../../errors/index.js';
import { createRepositories } from './index.js';

/** A repository on a fake driver that records each query and answers with `rows`. */
function setup(rows: unknown[][] = []) {
  const driver = jest.fn<Promise<{ rows: unknown[][] }>, [string, unknown[], string]>(async () => ({
    rows,
  }));
  const { sessions } = createRepositories(drizzle(driver));
  const lastQuery = () => {
    const [sql, params] = driver.mock.calls.at(-1)!;
    return { sql, params };
  };
  return { sessions, driver, lastQuery };
}

const now = new Date('2026-12-23T10:00:00.000Z');
const later = new Date('2027-03-23T10:00:00.000Z');
const tokenHash = Buffer.alloc(32, 7);

describe('session repository', () => {
  it('inserts every column the database has no default for', async () => {
    const { sessions, lastQuery } = setup();

    await sessions.insert({
      userId: 'user-1',
      tokenHash,
      userAgent: null,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: later,
      absoluteExpiresAt: later,
    });

    expect(lastQuery().sql).toContain('insert into "sessions"');
    expect(lastQuery().params).toEqual([
      'user-1',
      tokenHash,
      null,
      now.toISOString(),
      now.toISOString(),
      later.toISOString(),
      later.toISOString(),
    ]);
  });

  it('finds a session by token hash and does not select the hash', async () => {
    const stored = [
      'session-1',
      'user-1',
      '2026-12-23 10:00:00+00',
      '2026-12-23 10:00:00+00',
      '2027-03-23 10:00:00+00',
      '2027-03-23 10:00:00+00',
    ];
    const { sessions, lastQuery } = setup([stored]);

    await expect(sessions.findByTokenHash(tokenHash)).resolves.toEqual({
      id: 'session-1',
      userId: 'user-1',
      createdAt: now,
      lastUsedAt: now,
      expiresAt: later,
      absoluteExpiresAt: later,
    });
    expect(lastQuery().sql).toContain('where "sessions"."token_hash" = $1');
    expect(lastQuery().sql.split(' from ')[0]).not.toContain('token_hash');
    expect(lastQuery().params).toEqual([tokenHash, 1]);
  });

  it('returns undefined for an unknown token hash', async () => {
    await expect(setup().sessions.findByTokenHash(tokenHash)).resolves.toBeUndefined();
  });

  it('updates the usage timestamps of one session', async () => {
    const { sessions, lastQuery } = setup();

    await sessions.touch('session-1', { lastUsedAt: now, expiresAt: later });

    expect(lastQuery().sql).toBe(
      'update "sessions" set "last_used_at" = $1, "expires_at" = $2 where "sessions"."id" = $3',
    );
    expect(lastQuery().params).toEqual([now.toISOString(), later.toISOString(), 'session-1']);
  });

  it('deletes one session', async () => {
    const { sessions, lastQuery } = setup();

    await sessions.deleteById('session-1');

    expect(lastQuery()).toEqual({
      sql: 'delete from "sessions" where "sessions"."id" = $1',
      params: ['session-1'],
    });
  });

  it('deletes all sessions of a user', async () => {
    const { sessions, lastQuery } = setup();

    await sessions.deleteAllForUser('user-1');

    expect(lastQuery()).toEqual({
      sql: 'delete from "sessions" where "sessions"."user_id" = $1',
      params: ['user-1'],
    });
  });

  it('deletes only the expired sessions of a user', async () => {
    const { sessions, lastQuery } = setup();

    await sessions.deleteExpiredForUser('user-1', now);

    expect(lastQuery()).toEqual({
      sql: 'delete from "sessions" where ("sessions"."user_id" = $1 and "sessions"."expires_at" <= $2)',
      params: ['user-1', now.toISOString()],
    });
  });

  it('rejects with a DbError when the database fails', async () => {
    const { sessions, driver } = setup();
    driver.mockRejectedValue(new Error('down'));

    await expect(sessions.deleteById('session-1')).rejects.toThrow(DbError);
  });
});
