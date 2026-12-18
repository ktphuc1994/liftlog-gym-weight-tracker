import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

/** Registers `GET /health` (public; used by the Docker HEALTHCHECK). */
export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/health',
    {
      // The Docker HEALTHCHECK calls this every 30 s; at `info` its request lines would fill the
      // rotated local logs within weeks and clutter Loki. Errors on this route still log.
      logLevel: 'warn',
      schema: { response: { 200: z.object({ status: z.literal('ok') }) } },
    },
    async () => ({ status: 'ok' as const }),
  );
};
