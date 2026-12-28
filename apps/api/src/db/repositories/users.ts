import { and, eq } from 'drizzle-orm';
import { runInTransaction } from '../transaction.js';
import type { Database } from '../client.js';
import { identities, users } from '../schema.js';

type IdentityRow = typeof identities.$inferSelect;

/** A sign-in provider the app supports. */
export type Provider = IdentityRow['provider'];

/** What identifies an account at a sign-in provider. */
export type IdentityKey = Pick<IdentityRow, 'provider' | 'subject'>;

/** A stored identity, reduced to what a login needs. */
export type IdentityRecord = Pick<IdentityRow, 'id' | 'userId'>;

/** Profile fields taken from the provider; all are required so a login refreshes every one. */
export type UserProfile = Required<
  Omit<typeof users.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>
>;

/** A stored user with the providers that can sign in to it. */
export type UserWithProviders = Omit<typeof users.$inferSelect, 'updatedAt'> & {
  providers: Provider[];
};

/** Data access for the `users` and `identities` tables. Every method rejects when a query fails. */
export interface UserRepository {
  findIdentity: (key: IdentityKey) => Promise<IdentityRecord | undefined>;
  /** Stores a user and its first identity in one transaction. Resolves to the user id. */
  createWithIdentity: (key: IdentityKey, profile: UserProfile) => Promise<string>;
  /** Refreshes the user's profile and the identity's email and login time in one transaction. */
  recordLogin: (identity: IdentityRecord, profile: UserProfile, at: Date) => Promise<void>;
  findById: (id: string) => Promise<UserWithProviders | undefined>;
  /** Deletes the user; the database cascades to identities and sessions. */
  deleteById: (id: string) => Promise<void>;
}

/**
 * Creates the user repository.
 *
 * @param db - Drizzle database.
 * @returns The repository.
 */
export function createUserRepository(db: Database): UserRepository {
  return {
    async findIdentity({ provider, subject }) {
      const [row] = await db
        .select({ id: identities.id, userId: identities.userId })
        .from(identities)
        .where(and(eq(identities.provider, provider), eq(identities.subject, subject)))
        .limit(1);
      return row;
    },
    createWithIdentity: ({ provider, subject }, profile) =>
      runInTransaction(db, async (tx) => {
        const [user] = await tx.insert(users).values(profile).returning({ id: users.id });
        const userId = user!.id;
        await tx.insert(identities).values({ userId, provider, subject, email: profile.email });
        return userId;
      }),
    recordLogin: (identity, profile, at) =>
      runInTransaction(db, async (tx) => {
        await tx
          .update(users)
          .set({ ...profile, updatedAt: at })
          .where(eq(users.id, identity.userId));
        await tx
          .update(identities)
          .set({ email: profile.email, lastLoginAt: at })
          .where(eq(identities.id, identity.id));
      }),
    async findById(id) {
      // One row per identity; a user without any still yields one row (left join).
      const rows = await db
        .select({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          createdAt: users.createdAt,
          provider: identities.provider,
        })
        .from(users)
        .leftJoin(identities, eq(identities.userId, users.id))
        .where(eq(users.id, id));
      const [first] = rows;
      if (!first) return undefined;
      const providers = rows.flatMap((row) => (row.provider ? [row.provider] : []));
      return {
        id: first.id,
        email: first.email,
        displayName: first.displayName,
        avatarUrl: first.avatarUrl,
        createdAt: first.createdAt,
        providers: [...new Set(providers)],
      };
    },
    async deleteById(id) {
      await db.delete(users).where(eq(users.id, id));
    },
  };
}
