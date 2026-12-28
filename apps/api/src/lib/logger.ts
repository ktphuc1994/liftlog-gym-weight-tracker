import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { pino, stdTimeFunctions, type Bindings, type Logger, type LoggerOptions } from 'pino';
import { DEFAULT_CONFIG, loadLoggingConfig, type LoggingConfig } from '../config.js';

/** Accepted shape of an incoming `x-request-id` (ids are echoed in logs and headers). */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

/**
 * Builds the pino options shared by Fastify's built-in logger and standalone loggers.
 *
 * @param config - Validated runtime configuration.
 * @returns Pino options: level, ISO time, base fields, redaction and, only in development, the
 * pino-pretty transport.
 */
export function buildLoggerOptions(config: LoggingConfig): LoggerOptions {
  return {
    level: config.logLevel,
    timestamp: stdTimeFunctions.isoTime,
    // pid/hostname are dropped: the container name already identifies the host.
    base: { service: 'liftlog-api', env: config.nodeEnv },
    // Safety net only: Fastify's default req serializer does not log headers, but a future
    // serializer or ad-hoc log could. Never rely on redaction to justify logging secrets.
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.body',
        '*.password',
        '*.idToken',
        '*.token',
        '*.tokenHash',
        // `*.` matches nested keys only, so top-level fields need their own paths.
        'token',
        'idToken',
        'tokenHash',
      ],
      censor: '[REDACTED]',
    },
    // Production must emit plain JSON lines (one object per line) for the log collector;
    // pino-pretty is a devDependency and is never loaded outside development.
    ...(config.nodeEnv === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: { translateTime: 'SYS:standard', ignore: 'pid,hostname' },
          },
        }
      : {}),
  };
}

/**
 * Fastify `genReqId`: reuses the proxy's `x-request-id` when it is well formed, else generates one.
 *
 * Fastify's `requestIdHeader` would accept any client value as-is; validating it prevents log
 * injection and oversized ids.
 *
 * @param req - Incoming Node.js request.
 * @returns A request id matching `^[A-Za-z0-9._:-]{1,128}$` or a new UUID.
 */
export function genReqId(req: IncomingMessage): string {
  const header = req.headers['x-request-id'];
  return typeof header === 'string' && REQUEST_ID_PATTERN.test(header) ? header : randomUUID();
}

/**
 * Creates a standalone logger for code that runs outside a request (startup, future jobs).
 *
 * @param bindings - Fields added to every line, e.g. `{ component: 'startup' }`.
 * @param config - Logger config; when omitted it is read from the environment and falls back to
 * the defaults if the logging variables are invalid (this logger must work to report that very
 * error). Only `LOG_LEVEL` and `NODE_ENV` are read.
 * @returns A child logger with the same options as the request logger.
 */
export function createLogger(bindings: Bindings = {}, config?: LoggingConfig): Logger {
  return pino(buildLoggerOptions(config ?? safeConfig())).child(bindings);
}

function safeConfig(): LoggingConfig {
  try {
    return loadLoggingConfig();
  } catch {
    return DEFAULT_CONFIG;
  }
}
