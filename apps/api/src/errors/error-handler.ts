import { STATUS_CODES } from 'node:http';
import type { FastifyError, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { NodeEnv } from '../config.js';
import { AppError, codeForStatus } from './app-error.js';
import { DbError } from './db-error.js';

/** Statuses that signal client or security problems worth more than `info`. */
const WARN_STATUSES = new Set([401, 403, 429]);

/** Settings handed to {@link errorHandlerPlugin}. */
export interface ErrorHandlerOptions {
  nodeEnv: NodeEnv;
}

/**
 * Sets the error and 404 handlers. Every error body is
 * `{ statusCode, error, message, code }` and every 401 carries `WWW-Authenticate: Bearer`.
 *
 * @param app - Fastify instance (not encapsulated, thanks to `fastify-plugin`).
 * @param options - Environment, which decides whether 5xx messages are hidden.
 */
export const errorHandlerPlugin = fp<ErrorHandlerOptions>(
  async (app, { nodeEnv }) => {
    app.setErrorHandler((error: FastifyError, request: FastifyRequest, reply) => {
      const statusCode = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500;
      const code =
        error instanceof AppError
          ? error.code
          : error.validation
            ? 'VALIDATION_ERROR'
            : codeForStatus(statusCode);
      // Never leak internals: database failures in any environment, other 5xx in production.
      // Stacks are never returned.
      const hideMessage =
        error instanceof DbError || (statusCode >= 500 && nodeEnv === 'production');
      const reason =
        STATUS_CODES[statusCode] ?? (statusCode >= 500 ? 'Internal Server Error' : 'Error');

      if (statusCode >= 500) {
        request.log.error({ err: error }, 'request failed');
      } else {
        const level = WARN_STATUSES.has(statusCode) ? 'warn' : 'info';
        request.log[level]({ err: error }, 'request rejected');
      }
      if (statusCode === 401) reply.header('www-authenticate', 'Bearer');
      return reply
        .code(statusCode)
        .send({ statusCode, error: reason, message: hideMessage ? reason : error.message, code });
    });

    app.setNotFoundHandler((request, reply) => {
      request.log.info({ method: request.method, url: request.url }, 'route not found');
      return reply.code(404).send({
        statusCode: 404,
        error: 'Not Found',
        message: `Route ${request.method} ${request.url} not found`,
        code: codeForStatus(404),
      });
    });
  },
  { name: 'liftlog-errors' },
);
