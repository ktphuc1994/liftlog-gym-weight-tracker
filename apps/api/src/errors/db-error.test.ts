import { DrizzleQueryError, TransactionRollbackError } from 'drizzle-orm';
import { DatabaseError } from 'pg';
import { AppError } from './app-error.js';
import { DbError, toDbError } from './db-error.js';

const query = 'insert into "users" ("email") values ($1)';
const pgError = () =>
  Object.assign(new DatabaseError('duplicate key value SECRET-MESSAGE', 1, 'error'), {
    code: '23505',
    table: 'users',
    constraint: 'users_email_key',
    detail: 'Key (email)=(SECRET-DETAIL) already exists.',
  });
const queryError = (cause?: Error) => new DrizzleQueryError(query, ['SECRET-PARAM'], cause);

describe('toDbError', () => {
  it('keeps the SQL text and the Postgres identifiers, and no values', () => {
    const error = toDbError(queryError(pgError())) as DbError;

    expect(error).toBeInstanceOf(DbError);
    expect(error).not.toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      name: 'DbError',
      message: 'Database query failed',
      code: '23505',
      table: 'users',
      constraint: 'users_email_key',
      query,
    });
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify({ ...error, stack: error.stack })).not.toMatch(/SECRET|params|detail/);
  });

  it('keeps the code of a connection failure inside a query', () => {
    const cause = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });

    expect(toDbError(queryError(cause))).toMatchObject({ code: 'ECONNREFUSED', query });
  });

  it('keeps the SQL text of a query error without a cause', () => {
    const error = toDbError(queryError()) as DbError;

    expect(error.query).toBe(query);
    expect(error.code).toBeUndefined();
  });

  it.each([
    ['a plain error', new Error('plain')],
    ['a pool connection error', new Error('timeout exceeded when trying to connect')],
    ['a rollback', new TransactionRollbackError()],
    ['a DbError', new DbError()],
    ['a wrapped query error', new Error('wrapped', { cause: queryError(pgError()) })],
    ['a string', 'text'],
    ['undefined', undefined],
  ])('returns %s unchanged', (_label, value) => {
    expect(toDbError(value)).toBe(value);
  });
});
