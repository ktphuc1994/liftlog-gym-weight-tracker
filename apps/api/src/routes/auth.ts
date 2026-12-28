import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { createAuthService, userDtoSchema } from '../services/auth.js';
import type { GoogleIdTokenVerifier } from '../services/google.js';

/** Longest accepted ID token; real ones are around 1-2 KB. */
const ID_TOKEN_MAX_LENGTH = 4096;

/** Dependencies of the auth routes that are not decorated on the app. */
export interface AuthRoutesOptions {
  verifyGoogleIdToken: GoogleIdTokenVerifier;
  now: () => Date;
}

/**
 * Registers `POST /auth/google`, `/auth/logout` and `/auth/logout-all`. Needs the db and auth
 * plugins. No response may be cached.
 *
 * @param app - Fastify instance with the Zod type provider.
 * @param options - Google token verifier and clock.
 */
export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (app, options) => {
  const authService = createAuthService({
    users: app.repos.users,
    sessions: app.sessionService,
    verifyGoogleIdToken: options.verifyGoogleIdToken,
    now: options.now,
  });

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });

  app.post(
    '/auth/google',
    {
      schema: {
        body: z.object({ idToken: z.string().min(1).max(ID_TOKEN_MAX_LENGTH) }),
        response: {
          200: z.object({ token: z.string(), expiresAt: z.iso.datetime(), user: userDtoSchema }),
        },
      },
    },
    async (request) => {
      const { token, expiresAt, user } = await authService.loginWithGoogle(
        request.body.idToken,
        request.headers['user-agent'],
      );
      return { token, expiresAt: expiresAt.toISOString(), user };
    },
  );

  app.post('/auth/logout', { preHandler: app.requireAuth }, async (request, reply) => {
    // `requireAuth` has set the session.
    await app.sessionService.revoke(request.session!.id);
    return reply.code(204).send();
  });

  app.post('/auth/logout-all', { preHandler: app.requireAuth }, async (request, reply) => {
    await app.sessionService.revokeAll(request.user!.id);
    return reply.code(204).send();
  });
};
