import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { DestinationStream } from 'pino';
import type { Config } from './config.js';
import type { DbHandle } from './db/client.js';
import type { Repositories } from './db/repositories/index.js';
import { createFrameworkErrorHandler, errorHandlerPlugin } from './errors/index.js';
import { buildLoggerOptions, genReqId } from './lib/logger.js';
import { authPlugin } from './plugins/auth.js';
import { dbPlugin } from './plugins/db.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';
import type { GoogleIdTokenVerifier } from './services/google.js';

/** External dependencies of the app, injected so tests can replace them. */
export interface AppDeps {
  db: DbHandle;
  repos: Repositories;
  verifyGoogleIdToken: GoogleIdTokenVerifier;
  /** Clock used for session expiry and login times. */
  now: () => Date;
  /** Where log lines go instead of stdout, so tests can read them. */
  logStream?: DestinationStream;
}

/**
 * Builds the Fastify instance without listening (side-effect free, testable with `app.inject()`).
 *
 * @param config - Validated runtime configuration.
 * @param deps - Database handle, repositories, Google verifier and clock; the handle is closed by `app.close()`.
 * @returns The configured Fastify instance with hooks, handlers and routes registered.
 */
export function buildApp(config: Config, deps: AppDeps): FastifyInstance {
  const app = Fastify({
    logger: {
      ...buildLoggerOptions(config),
      ...(deps.logStream ? { stream: deps.logStream } : {}),
    },
    // The request id is logged under `reqId` (Fastify's default log label), so no
    // `requestIdLogLabel` is set: that option is deprecated in Fastify 5.12.
    requestIdHeader: false,
    genReqId,
    // Errors raised before routing (malformed URL, over-long parameter) bypass the error handler.
    frameworkErrors: createFrameworkErrorHandler(config.nodeEnv),
    // The API is reachable only from the nginx-proxy-manager Docker network, whose container IP
    // is dynamic, so a fixed allow-list would break on recreation. Revisit (restrict to the proxy
    // network CIDR) before adding rate limiting or any IP-based decision.
    trustProxy: true,
  });

  // Zod schemas validate requests and serialize responses; validation failures reach the error
  // handler as 400 errors.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  app.register(errorHandlerPlugin, { nodeEnv: config.nodeEnv });
  app.register(dbPlugin, { db: deps.db, repos: deps.repos });
  app.register(authPlugin, {
    sessionIdleDays: config.sessionIdleDays,
    sessionMaxDays: config.sessionMaxDays,
    now: deps.now,
  });

  const zodApp = app.withTypeProvider<ZodTypeProvider>();
  zodApp.register(healthRoutes);
  zodApp.register(authRoutes, {
    verifyGoogleIdToken: deps.verifyGoogleIdToken,
    now: deps.now,
  });
  zodApp.register(meRoutes);

  return app;
}
