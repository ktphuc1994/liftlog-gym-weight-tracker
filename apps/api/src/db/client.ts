import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { createLogger } from '../lib/logger.js';

/** Driver-independent Drizzle database, so tests can substitute `drizzle-orm/pg-proxy`. */
export type Database = PgDatabase<PgQueryResultHKT>;

/** A database together with the way to release its connections. */
export interface DbHandle {
  db: Database;
  close: () => Promise<void>;
}

/**
 * Creates the Postgres connection pool and the Drizzle database on top of it. No connection is
 * opened until the first query, so this succeeds while the database is down.
 *
 * @param url - Postgres connection URL (secret: never log it).
 * @returns The database handle; `close` ends the pool.
 */
export function createDb(url: string): DbHandle {
  const pool = new Pool({ connectionString: url });
  const logger = createLogger({ component: 'db' });
  // Without a listener, an error on an idle connection (e.g. Postgres restart) kills the process.
  // Only code and message are logged: pg-pool attaches the whole client to the error object.
  pool.on('error', (err: Error & { code?: string }) => {
    logger.error({ code: err.code, reason: err.message }, 'idle database connection failed');
  });
  return { db: drizzle({ client: pool }), close: () => pool.end() };
}
