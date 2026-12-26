import { drizzle } from 'drizzle-orm/node-postgres';
import { DbError } from '../../errors/index.js';
import { createRepositories } from './index.js';

const now = new Date('2026-12-24T10:00:00.000Z');
const key = { provider: 'google' as const, subject: 'sub-1' };
const profile = { email: 'a@example.com', displayName: 'Ann', avatarUrl: null };

/**
 * A repository on a mocked `pg` client (pg-proxy has no transactions). Each statement starting
 * with a key of `results` returns those rows; one starting with `failing` rejects.
 */
function setup(results: Record<string, unknown[][]> = {}, failing?: string) {
  const statements: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (config: { text: string }, params: unknown[] = []) => {
    statements.push({ sql: config.text, params });
    if (failing && config.text.startsWith(failing)) {
      throw Object.assign(new Error('SECRET-MESSAGE'), {
        code: '23505',
        constraint: 'identities_provider_subject_unique',
      });
    }
    const match = Object.entries(results).find(([start]) => config.text.startsWith(start));
    return { rows: match?.[1] ?? [] };
  });
  const client = { query } as unknown as NonNullable<Parameters<typeof drizzle>[0]>;
  const { users } = createRepositories(drizzle({ client: client as never }));
  const sql = () => statements.map((statement) => statement.sql);
  return { users, statements, sql };
}

describe('user repository', () => {
  it('finds an identity by provider and subject', async () => {
    const { users, statements } = setup({ select: [['identity-1', 'user-1']] });

    await expect(users.findIdentity(key)).resolves.toEqual({
      id: 'identity-1',
      userId: 'user-1',
    });
    expect(statements[0]!.sql).toContain(
      'where ("identities"."provider" = $1 and "identities"."subject" = $2)',
    );
    expect(statements[0]!.params).toEqual(['google', 'sub-1', 1]);
  });

  it('returns undefined for an unknown identity', async () => {
    await expect(setup().users.findIdentity(key)).resolves.toBeUndefined();
  });

  it('creates the user and its identity in one transaction', async () => {
    const { users, statements, sql } = setup({ 'insert into "users"': [['user-1']] });

    await expect(users.createWithIdentity(key, profile)).resolves.toBe('user-1');

    expect(sql()).toEqual([
      'begin',
      expect.stringContaining('insert into "users"'),
      expect.stringContaining('insert into "identities"'),
      'commit',
    ]);
    expect(statements[2]!.params).toEqual(['user-1', 'google', 'sub-1', 'a@example.com']);
  });

  it('rolls back and rejects with a DbError when the identity already exists', async () => {
    const { users, sql } = setup(
      { 'insert into "users"': [['user-1']] },
      'insert into "identities"',
    );

    const run = users.createWithIdentity(key, profile);

    await expect(run).rejects.toBeInstanceOf(DbError);
    await expect(run).rejects.toMatchObject({
      code: '23505',
      constraint: 'identities_provider_subject_unique',
    });
    expect(sql().at(-1)).toBe('rollback');
  });

  it('refreshes the profile, the identity email and the login time in one transaction', async () => {
    const { users, statements, sql } = setup();

    await users.recordLogin({ id: 'identity-1', userId: 'user-1' }, profile, now);

    expect(sql()).toEqual([
      'begin',
      'update "users" set "email" = $1, "display_name" = $2, "avatar_url" = $3, "updated_at" = $4 where "users"."id" = $5',
      'update "identities" set "email" = $1, "last_login_at" = $2 where "identities"."id" = $3',
      'commit',
    ]);
    expect(statements[1]!.params).toEqual([
      'a@example.com',
      'Ann',
      null,
      now.toISOString(),
      'user-1',
    ]);
    expect(statements[2]!.params).toEqual(['a@example.com', now.toISOString(), 'identity-1']);
  });

  const stored = (provider: string | null) => [
    'user-1',
    'a@example.com',
    'Ann',
    null,
    '2026-12-24 10:00:00+00',
    provider,
  ];

  it.each([
    ['one identity', [stored('google')], ['google']],
    ['two identities of a provider', [stored('google'), stored('google')], ['google']],
    ['no identity', [stored(null)], []],
  ])('finds a user with its providers (%s)', async (_label, rows, providers) => {
    const { users, sql } = setup({ select: rows });

    await expect(users.findById('user-1')).resolves.toEqual({
      id: 'user-1',
      ...profile,
      createdAt: now,
      providers,
    });
    expect(sql()[0]).toContain('left join "identities"');
  });

  it('returns undefined for an unknown user', async () => {
    await expect(setup().users.findById('user-1')).resolves.toBeUndefined();
  });

  it('deletes the user', async () => {
    const { users, statements } = setup();

    await users.deleteById('user-1');

    expect(statements).toEqual([
      { sql: 'delete from "users" where "users"."id" = $1', params: ['user-1'] },
    ]);
  });
});
