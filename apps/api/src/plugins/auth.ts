import type { FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import type { SessionRecord } from '../db/repositories/sessions.js';
import { createSessionService, unauthenticated, type SessionService } from '../services/session.js';

/** The signed-in user of a request. */
export interface AuthUser {
  id: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    sessionService: SessionService;
    /** `preHandler` that rejects with 401 unless the request carries a valid session token. */
    requireAuth: preHandlerAsyncHookHandler;
  }
  interface FastifyRequest {
    /** Set by `requireAuth`; `null` on unguarded routes. */
    user: AuthUser | null;
    /** Set by `requireAuth`; `null` on unguarded routes. */
    session: SessionRecord | null;
  }
}

/** Settings handed to {@link authPlugin}. */
export interface AuthPluginOptions {
  sessionIdleDays: number;
  sessionMaxDays: number;
  now: () => Date;
}

/** `Bearer <token>`; the scheme name is case-insensitive (RFC 7235). */
const BEARER = /^Bearer +(\S+)$/i;

/**
 * Decorates `app.sessionService`, `app.requireAuth`, `request.user` and `request.session`.
 * Needs the session repository of the db plugin.
 *
 * @param app - Fastify instance (not encapsulated, thanks to `fastify-plugin`).
 * @param options - Session lifetime settings and clock.
 */
export const authPlugin = fp<AuthPluginOptions>(
  async (app, { sessionIdleDays, sessionMaxDays, now }) => {
    const sessionService = createSessionService({
      sessions: app.repos.sessions,
      idleDays: sessionIdleDays,
      maxDays: sessionMaxDays,
      now,
    });

    app.decorate('sessionService', sessionService);
    app.decorateRequest('user', null);
    app.decorateRequest('session', null);
    app.decorate('requireAuth', async (request: FastifyRequest) => {
      const token = BEARER.exec(request.headers.authorization ?? '')?.[1];
      if (!token) throw unauthenticated();
      const session = await sessionService.authenticate(token);
      request.session = session;
      request.user = { id: session.userId };
    });
  },
  { name: 'liftlog-auth', dependencies: ['liftlog-db'] },
);
