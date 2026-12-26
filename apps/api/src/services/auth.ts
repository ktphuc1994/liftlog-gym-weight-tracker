import { z } from 'zod';
import type { UserRepository, UserWithProviders } from '../db/repositories/users.js';
import { IDENTITY_UNIQUE_CONSTRAINT } from '../db/schema.js';
import { AppError, DbError } from '../errors/index.js';
import type { GoogleIdTokenVerifier } from './google.js';
import type { SessionService } from './session.js';

/** Postgres error code of a unique constraint violation. */
const UNIQUE_VIOLATION = '23505';

/** The user as clients see it. */
export const userDtoSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  providers: z.array(z.enum(['google'])),
  createdAt: z.iso.datetime(),
});

/** The user as clients see it. */
export type UserDto = z.infer<typeof userDtoSchema>;

/**
 * Maps a stored user to its public form.
 *
 * @param user - Stored user.
 * @returns The DTO.
 */
export function toUserDto({ createdAt, ...user }: UserWithProviders): UserDto {
  return { ...user, createdAt: createdAt.toISOString() };
}

/** Dependencies of the auth service. */
export interface AuthServiceOptions {
  users: UserRepository;
  sessions: Pick<SessionService, 'create' | 'cleanupExpired'>;
  verifyGoogleIdToken: GoogleIdTokenVerifier;
  now: () => Date;
}

/** Sign-in. */
export interface AuthService {
  /**
   * Signs in with a Google ID token, creating the user on first use.
   *
   * @throws AppError 401 `GOOGLE_TOKEN_INVALID` or `EMAIL_NOT_VERIFIED`, 503
   * `UPSTREAM_UNAVAILABLE`; DbError when a query fails.
   */
  loginWithGoogle: (
    idToken: string,
    userAgent?: string,
  ) => Promise<{ token: string; expiresAt: Date; user: UserDto }>;
}

const isDuplicateIdentity = (error: unknown): boolean =>
  error instanceof DbError &&
  error.code === UNIQUE_VIOLATION &&
  error.constraint === IDENTITY_UNIQUE_CONSTRAINT;

/**
 * Creates the auth service.
 *
 * @param options - User repository, session service, token verifier and clock.
 * @returns The service.
 */
export function createAuthService(options: AuthServiceOptions): AuthService {
  const { users, sessions, verifyGoogleIdToken, now } = options;

  /** Returns the id of the user of a verified Google account, creating or refreshing it. */
  async function findOrCreateUser(idToken: string): Promise<string> {
    const claims = await verifyGoogleIdToken(idToken);
    if (!claims.emailVerified || !claims.email) {
      throw new AppError(401, 'EMAIL_NOT_VERIFIED', 'The Google email address is not verified');
    }
    const key = { provider: 'google' as const, subject: claims.subject };
    const profile = { email: claims.email, displayName: claims.name, avatarUrl: claims.picture };

    let identity = await users.findIdentity(key);
    if (!identity) {
      try {
        return await users.createWithIdentity(key, profile);
      } catch (error) {
        // Another first login of the same account committed in between: sign in to its user.
        if (!isDuplicateIdentity(error)) throw error;
        identity = await users.findIdentity(key);
        if (!identity) throw error;
      }
    }
    await users.recordLogin(identity, profile, now());
    return identity.userId;
  }

  return {
    async loginWithGoogle(idToken, userAgent) {
      const userId = await findOrCreateUser(idToken);
      await sessions.cleanupExpired(userId);
      const user = await users.findById(userId);
      // Only possible when the account is deleted while it signs in.
      if (!user) throw new Error('Signed-in user no longer exists');
      const session = await sessions.create(userId, userAgent);
      return { ...session, user: toUserDto(user) };
    },
  };
}
