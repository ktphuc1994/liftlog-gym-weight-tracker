import { drizzle } from 'drizzle-orm/pg-proxy';
import { DbError } from '../../errors/index.js';
import { createRepositories } from './index.js';

const now = new Date('2026-12-23T10:00:00.000Z');
const tokenHash = Buffer.alloc(32);

describe('createRepositories', () => {
  it('rejects every repository method with a DbError when its query fails', async () => {
    const { sessions, users } = createRepositories(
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

    const key = { provider: 'google' as const, subject: 'sub-1' };
    const profile = { email: 'a@example.com', displayName: null, avatarUrl: null };
    // The two transactional methods are covered in users.test.ts: pg-proxy has no transactions.
    const userCalls: Record<keyof typeof users, () => Promise<unknown>> = {
      findIdentity: () => users.findIdentity(key),
      createWithIdentity: () => users.createWithIdentity(key, profile),
      recordLogin: () => users.recordLogin({ id: 'identity-1', userId: 'user-1' }, profile, now),
      findById: () => users.findById('user-1'),
      deleteById: () => users.deleteById('user-1'),
    };
    const { createWithIdentity, recordLogin, ...queries } = userCalls;

    await expect(createWithIdentity()).rejects.toThrow();
    await expect(recordLogin()).rejects.toThrow();
    for (const call of [...Object.values(calls), ...Object.values(queries)]) {
      await expect(call()).rejects.toBeInstanceOf(DbError);
    }
  });
});
