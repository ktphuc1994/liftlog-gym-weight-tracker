import { toDbError } from '../errors/index.js';
import type { Database } from './client.js';

/** The database handle a transaction callback receives. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Runs `fn` in a database transaction, rolled back when `fn` rejects.
 *
 * @param db - Drizzle database.
 * @param fn - Work to run on the transaction.
 * @returns What `fn` returns.
 * @throws DbError when a query fails, including `begin`, `commit` and `rollback`; any other
 * error of `fn` or the driver is passed on unchanged.
 */
export async function runInTransaction<T>(
  db: Database,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  try {
    return await db.transaction(fn);
  } catch (error) {
    throw toDbError(error);
  }
}
