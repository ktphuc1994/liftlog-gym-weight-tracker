import { toDbError } from '../../errors/index.js';
import type { Database } from '../client.js';
import { createSessionRepository, type SessionRepository } from './sessions.js';
import { createUserRepository, type UserRepository } from './users.js';

/** Data access objects injected into the app. Their methods reject with `DbError`. */
export interface Repositories {
  sessions: SessionRepository;
  users: UserRepository;
}

type AsyncMethod = (...args: unknown[]) => Promise<unknown>;

/** Copies a repository so that any error leaving one of its methods goes through `toDbError`. */
function withDbErrors<T extends object>(repository: T): T {
  const methods = Object.entries(repository) as [string, AsyncMethod][];
  return Object.fromEntries(
    methods.map(([name, method]) => [
      name,
      async (...args: unknown[]) => {
        try {
          return await method(...args);
        } catch (error) {
          throw toDbError(error);
        }
      },
    ]),
  ) as T;
}

/**
 * Creates every repository on one database.
 *
 * @param db - Drizzle database or transaction.
 * @returns The repositories.
 */
export function createRepositories(db: Database): Repositories {
  return {
    sessions: withDbErrors(createSessionRepository(db)),
    users: withDbErrors(createUserRepository(db)),
  };
}
