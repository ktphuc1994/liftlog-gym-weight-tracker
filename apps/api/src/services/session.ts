import type { SessionRecord, SessionRepository } from '../db/repositories/sessions.js';
import { AppError } from '../errors/index.js';
import { generateToken, hashToken, TOKEN_PATTERN } from '../lib/token.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A session in use is written at most once per this interval. */
const SLIDE_INTERVAL_MS = 60 * 60 * 1000;
const USER_AGENT_MAX_LENGTH = 512;

/** Dependencies and settings of the session service. */
export interface SessionServiceOptions {
  sessions: SessionRepository;
  /** A session expires after this many days without use. */
  idleDays: number;
  /** A session never lives longer than this many days after its creation. */
  maxDays: number;
  /** Clock, injected so tests control expiry. */
  now: () => Date;
}

/** Session life cycle. Every method rejects when a query fails. */
export interface SessionService {
  /** Stores a new session and returns its token, which cannot be recovered later. */
  create: (userId: string, userAgent?: string) => Promise<{ token: string; expiresAt: Date }>;
  /**
   * Resolves a token to its session and slides the expiry.
   *
   * @throws AppError 401 `UNAUTHENTICATED` for a malformed or unknown token, 401
   * `SESSION_EXPIRED` for an expired session, which is deleted.
   */
  authenticate: (token: string) => Promise<SessionRecord>;
  /** Deletes one session. */
  revoke: (sessionId: string) => Promise<void>;
  /** Deletes every session of a user. */
  revokeAll: (userId: string) => Promise<void>;
  /** Deletes the expired sessions of a user. */
  cleanupExpired: (userId: string) => Promise<void>;
}

/**
 * The error for a request without a usable session token.
 *
 * @returns A 401 `UNAUTHENTICATED` error.
 */
export function unauthenticated(): AppError {
  return new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
}

/**
 * Creates the session service.
 *
 * @param options - Repository, lifetime settings and clock.
 * @returns The service.
 */
export function createSessionService(options: SessionServiceOptions): SessionService {
  const { sessions, idleDays, maxDays, now } = options;

  /** Idle expiry counted from `from`, never beyond the cap stored with the session. */
  const idleExpiry = (from: Date, absoluteExpiresAt: Date): Date =>
    new Date(Math.min(from.getTime() + idleDays * DAY_MS, absoluteExpiresAt.getTime()));

  return {
    async create(userId, userAgent) {
      const token = generateToken();
      const createdAt = now();
      const absoluteExpiresAt = new Date(createdAt.getTime() + maxDays * DAY_MS);
      const expiresAt = idleExpiry(createdAt, absoluteExpiresAt);
      await sessions.insert({
        userId,
        tokenHash: hashToken(token),
        userAgent: userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
        createdAt,
        lastUsedAt: createdAt,
        expiresAt,
        absoluteExpiresAt,
      });
      return { token, expiresAt };
    },

    async authenticate(token) {
      // Malformed input is rejected before it costs a query.
      if (!TOKEN_PATTERN.test(token)) throw unauthenticated();
      const session = await sessions.findByTokenHash(hashToken(token));
      if (!session) throw unauthenticated();

      const current = now();
      if (current >= session.expiresAt || current >= session.absoluteExpiresAt) {
        await sessions.deleteById(session.id);
        throw new AppError(401, 'SESSION_EXPIRED', 'Session expired');
      }
      if (current.getTime() - session.lastUsedAt.getTime() <= SLIDE_INTERVAL_MS) return session;

      const slid = {
        lastUsedAt: current,
        expiresAt: idleExpiry(current, session.absoluteExpiresAt),
      };
      await sessions.touch(session.id, slid);
      return { ...session, ...slid };
    },

    revoke: (sessionId) => sessions.deleteById(sessionId),
    revokeAll: (userId) => sessions.deleteAllForUser(userId),
    cleanupExpired: (userId) => sessions.deleteExpiredForUser(userId, now()),
  };
}
