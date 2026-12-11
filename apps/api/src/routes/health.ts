import type { FastifyPluginAsync } from 'fastify';

/** Registers `GET /health` (public; used by the Docker HEALTHCHECK). */
export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    '/health',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: { status: { const: 'ok' } },
            required: ['status'],
          },
        },
      },
    },
    async () => ({ status: 'ok' }),
  );
};
