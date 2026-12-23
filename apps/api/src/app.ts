import { STATUS_CODES } from 'node:http';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Config } from './config.js';
import type { DbHandle } from './db/client.js';
import type { Repositories } from './db/repositories/index.js';
import { buildLoggerOptions, genReqId } from './lib/logger.js';
import { dbPlugin } from './plugins/db.js';
import { healthRoutes } from './routes/health.js';

/** Statuses that signal client or security problems worth more than `info`. */
const WARN_STATUSES = new Set([401, 403, 429]);

/** External dependencies of the app, injected so tests can replace them. */
export interface AppDeps {
  db: DbHandle;
  repos: Repositories;
}

/**
 * Builds the Fastify instance without listening (side-effect free, testable with `app.inject()`).
 *
 * @param config - Validated runtime configuration.
 * @param deps - Database handle and repositories; the handle is closed by `app.close()`.
 * @returns The configured Fastify instance with hooks, handlers and routes registered.
 */
export function buildApp(config: Config, deps: AppDeps): FastifyInstance {
  const app = Fastify({
    logger: buildLoggerOptions(config),
    // The request id is logged under `reqId` (Fastify's default log label), so no
    // `requestIdLogLabel` is set: that option is deprecated in Fastify 5.12.
    requestIdHeader: false,
    genReqId,
    // The API is reachable only from the nginx-proxy-manager Docker network, whose container IP
    // is dynamic, so a fixed allow-list would break on recreation. Revisit (restrict to the proxy
    // network CIDR) before adding rate limiting or any IP-based decision.
    trustProxy: true,
  });

  // Zod schemas validate requests and serialize responses; validation failures reach the error
  // handler below as 400 errors.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  app.setErrorHandler((error: FastifyError, request: FastifyRequest, reply) => {
    const statusCode = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500;
    if (statusCode >= 500) {
      request.log.error({ err: error }, 'request failed');
      // Never leak internals in production; stacks are never returned in any environment.
      const message = config.nodeEnv === 'production' ? 'Internal Server Error' : error.message;
      return reply
        .code(statusCode)
        .send({ statusCode, error: STATUS_CODES[statusCode] ?? 'Internal Server Error', message });
    }
    const level = WARN_STATUSES.has(statusCode) ? 'warn' : 'info';
    request.log[level]({ err: error }, 'request rejected');
    return reply
      .code(statusCode)
      .send({ statusCode, error: STATUS_CODES[statusCode] ?? 'Error', message: error.message });
  });

  app.setNotFoundHandler((request, reply) => {
    request.log.info({ method: request.method, url: request.url }, 'route not found');
    return reply.code(404).send({
      statusCode: 404,
      error: 'Not Found',
      message: `Route ${request.method} ${request.url} not found`,
    });
  });

  app.register(dbPlugin, deps);

  const zodApp = app.withTypeProvider<ZodTypeProvider>();
  zodApp.register(healthRoutes);

  return app;
}
