import { is, SQL } from 'drizzle-orm';
import { getTableConfig, PgDialect, type PgTable } from 'drizzle-orm/pg-core';
import { identities, sessions, users } from './schema.js';

const dialect = new PgDialect();
const toText = (value: unknown) => (is(value, SQL) ? dialect.sqlToQuery(value).sql : value);
const column = (table: PgTable, name: string) =>
  getTableConfig(table).columns.find((candidate) => candidate.name === name)!;

describe('schema', () => {
  it.each([users, identities, sessions])(
    'generates UUIDv7 primary keys in the database',
    (table) => {
      const id = column(table, 'id');

      expect(id.primary).toBe(true);
      expect(toText(id.default)).toBe('uuidv7()');
    },
  );

  it('stores the token hash as unique, required bytea and passes Buffers through', () => {
    const tokenHash = column(sessions, 'token_hash');
    const digest = Buffer.from([0x00, 0x7f, 0xff]);

    expect(tokenHash.getSQLType()).toBe('bytea');
    expect(tokenHash.notNull).toBe(true);
    expect(tokenHash.isUnique).toBe(true);
    expect(tokenHash.mapToDriverValue(digest)).toBe(digest);
    expect(tokenHash.mapFromDriverValue(digest)).toBe(digest);
  });

  it.each([identities, sessions])('cascades user deletion and indexes user_id', (table) => {
    const { foreignKeys, indexes } = getTableConfig(table);

    expect(foreignKeys).toHaveLength(1);
    expect(foreignKeys[0]!.onDelete).toBe('cascade');
    expect(foreignKeys[0]!.reference().foreignTable).toBe(users);
    expect(indexes.map((idx) => idx.config.columns.map((c) => 'name' in c && c.name))).toEqual([
      ['user_id'],
    ]);
  });

  it('allows one identity per provider and subject, for known providers only', () => {
    const { uniqueConstraints, checks } = getTableConfig(identities);

    expect(uniqueConstraints.map((u) => u.columns.map((c) => c.name))).toEqual([
      ['provider', 'subject'],
    ]);
    expect(checks.map((c) => toText(c.value))).toEqual([`"identities"."provider" in ('google')`]);
  });

  it('requires an email for a user', () => {
    expect(column(users, 'email').notNull).toBe(true);
  });
});
