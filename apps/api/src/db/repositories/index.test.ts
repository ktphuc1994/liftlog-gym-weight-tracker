import { drizzle } from 'drizzle-orm/pg-proxy';
import { DbError } from '../../errors/index.js';
import { createRepositories } from './index.js';

const now = new Date('2026-12-23T10:00:00.000Z');
const tokenHash = Buffer.alloc(32);

describe('createRepositories', () => {
  it('rejects every repository method with a DbError when its query fails', async () => {
    const { sessions } = createRepositories(
      drizzle(async () => {
        throw Object.assign(new Error('SECRET-MESSAGE'), { code: '57P01' });
      }),
    );
    // Typed by method name, so a new method does not compile until it is listed here.
    const calls: Record<keyof typeof sessions, () => Promise<unknown>> = {
      insert: () =>
        sessions.insert({
          userId: 'user-1',
          tokenHash,
          userAgent: null,
          createdAt: now,
          lastUsedAt: now,
          expiresAt: now,
          absoluteExpiresAt: now,
        }),
      findByTokenHash: () => sessions.findByTokenHash(tokenHash),
      touch: () => sessions.touch('session-1', { lastUsedAt: now, expiresAt: now }),
      deleteById: () => sessions.deleteById('session-1'),
      deleteAllForUser: () => sessions.deleteAllForUser('user-1'),
      deleteExpiredForUser: () => sessions.deleteExpiredForUser('user-1', now),
    };

    for (const call of Object.values(calls)) {
      await expect(call()).rejects.toBeInstanceOf(DbError);
    }
  });
});
