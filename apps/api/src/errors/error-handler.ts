import { STATUS_CODES } from 'node:http';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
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

/** Logs the failure at the level of its status and sends the error body. */
function sendError(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
  nodeEnv: NodeEnv,
  statusCode = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500,
) {
  const code =
    error instanceof AppError
      ? error.code
      : error.validation
        ? 'VALIDATION_ERROR'
        : codeForStatus(statusCode);
  // Never leak internals: database failures in any environment, other 5xx in production.
  // Stacks are never returned.
  const hideMessage = error instanceof DbError || (statusCode >= 500 && nodeEnv === 'production');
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
}

/**
 * Creates Fastify's `frameworkErrors` handler, for failures raised before a route is chosen. They
 * skip the error handler and every hook, so the body and `x-request-id` are set here.
 *
 * @param nodeEnv - Environment, which decides whether 5xx messages are hidden.
 * @returns The handler. A malformed URL and an over-long route parameter are answered with 400.
 */
export function createFrameworkErrorHandler(nodeEnv: NodeEnv) {
  return (error: FastifyError, request: FastifyRequest, reply: FastifyReply): void => {
    reply.header('x-request-id', request.id);
    // Fastify gives an over-long parameter 414; the API treats it as any other bad request.
    const statusCode = error.code === 'FST_ERR_MAX_PARAM_LENGTH' ? 400 : undefined;
    sendError(error, request, reply, nodeEnv, statusCode);
  };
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
    app.setErrorHandler((error: FastifyError, request, reply) =>
      sendError(error, request, reply, nodeEnv),
    );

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
