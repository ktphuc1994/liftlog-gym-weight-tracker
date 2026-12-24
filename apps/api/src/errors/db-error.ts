import { DrizzleQueryError } from 'drizzle-orm';

/** What is kept of a failed query: no parameter values and no row data. */
export interface DbErrorFields {
  /** Postgres error code, or the driver's code for a connection failure. */
  code?: string;
  table?: string;
  constraint?: string;
  /** Parameterized SQL text (`$1`, `$2` placeholders). */
  query?: string;
}

/**
 * A failed database query, safe to log. It holds no `cause`: the underlying errors carry
 * parameter values and row data. It is not an `AppError`, so it is answered with a generic 500.
 */
export class DbError extends Error {
  readonly code?: string;
  readonly table?: string;
  readonly constraint?: string;
  readonly query?: string;

  /**
   * @param fields - The safe fields of the failure.
   */
  constructor({ code, table, constraint, query }: DbErrorFields = {}) {
    super('Database query failed');
    this.name = 'DbError';
    this.code = code;
    this.table = table;
    this.constraint = constraint;
    this.query = query;
  }
}

const text = (source: unknown, key: string): string | undefined => {
  const value = (source as Record<string, unknown> | null | undefined)?.[key];
  return typeof value === 'string' ? value : undefined;
};

/**
 * Converts a failed Drizzle query to a {@link DbError}. Drizzle's `params` and `message` (which
 * appends the params) and the Postgres `detail` are never copied.
 *
 * @param error - Anything thrown.
 * @returns A `DbError` for a `DrizzleQueryError`; otherwise `error` itself, since pool connection
 * errors and Drizzle's other errors carry no parameter values.
 */
export function toDbError(error: unknown): unknown {
  if (!(error instanceof DrizzleQueryError)) return error;
  // Drizzle wraps the driver error, which holds the Postgres fields, as its direct `cause`.
  const cause: unknown = error.cause;
  return new DbError({
    code: text(cause, 'code'),
    table: text(cause, 'table'),
    constraint: text(cause, 'constraint'),
    query: error.query,
  });
}
