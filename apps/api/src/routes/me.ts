import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { toUserDto, userDtoSchema } from '../services/auth.js';
import { unauthenticated } from '../services/session.js';

/**
 * Registers `GET /me` and `DELETE /me` for the signed-in user. Needs the db and auth plugins.
 * No response may be cached.
 *
 * @param app - Fastify instance with the Zod type provider.
 */
export const meRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });

  app.get(
    '/me',
    { preHandler: app.requireAuth, schema: { response: { 200: userDtoSchema } } },
    async (request) => {
      // `requireAuth` has set the user.
      const user = await app.repos.users.findById(request.user!.id);
      // The account can be deleted between the session lookup and this query.
      if (!user) throw unauthenticated();
      return toUserDto(user);
    },
  );

  app.delete('/me', { preHandler: app.requireAuth }, async (request, reply) => {
    await app.repos.users.deleteById(request.user!.id);
    return reply.code(204).send();
  });
};
