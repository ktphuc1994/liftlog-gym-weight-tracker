import { and, eq, lte } from 'drizzle-orm';
import type { Database } from '../client.js';
import { sessions } from '../schema.js';

/**
 * Values of a new session, derived from the table. `id` comes from the database; the
 * timestamp columns have no database default, so they stay required. `tokenHash` is the
 * SHA-256 digest of the session token.
 */
export type NewSession = Omit<typeof sessions.$inferInsert, 'id'>;

/**
 * A stored session as read back: no `userAgent`, and no token hash (the query does not
 * select it) so it cannot end up in a log.
 */
export type SessionRecord = Omit<typeof sessions.$inferSelect, 'tokenHash' | 'userAgent'>;

/** Data access for the `sessions` table. Every method rejects when the query fails. */
export interface SessionRepository {
  insert: (session: NewSession) => Promise<void>;
  findByTokenHash: (tokenHash: Buffer) => Promise<SessionRecord | undefined>;
  touch: (id: string, values: { lastUsedAt: Date; expiresAt: Date }) => Promise<void>;
  deleteById: (id: string) => Promise<void>;
  deleteAllForUser: (userId: string) => Promise<void>;
  deleteExpiredForUser: (userId: string, now: Date) => Promise<void>;
}

/**
 * Creates the session repository.
 *
 * @param db - Drizzle database.
 * @returns The repository.
 */
export function createSessionRepository(db: Database): SessionRepository {
  return {
    async insert(session) {
      await db.insert(sessions).values(session);
    },
    async findByTokenHash(tokenHash) {
      const [row] = await db
        .select({
          id: sessions.id,
          userId: sessions.userId,
          createdAt: sessions.createdAt,
          lastUsedAt: sessions.lastUsedAt,
          expiresAt: sessions.expiresAt,
          absoluteExpiresAt: sessions.absoluteExpiresAt,
        })
        .from(sessions)
        .where(eq(sessions.tokenHash, tokenHash))
        .limit(1);
      return row;
    },
    async touch(id, values) {
      await db.update(sessions).set(values).where(eq(sessions.id, id));
    },
    async deleteById(id) {
      await db.delete(sessions).where(eq(sessions.id, id));
    },
    async deleteAllForUser(userId) {
      await db.delete(sessions).where(eq(sessions.userId, userId));
    },
    async deleteExpiredForUser(userId, now) {
      await db
        .delete(sessions)
        .where(and(eq(sessions.userId, userId), lte(sessions.expiresAt, now)));
    },
  };
}
