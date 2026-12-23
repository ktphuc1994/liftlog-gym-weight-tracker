import { z } from 'zod';
import { POSTGRES_URL_PATTERN } from './db/postgres-url.js';
import { commaSeparatedList } from './lib/zod-helpers.js';

/** Pino levels accepted for `LOG_LEVEL`. */
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Runtime environments accepted for `NODE_ENV`. */
export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

/** Validated runtime configuration. */
export interface Config {
  port: number;
  host: string;
  logLevel: LogLevel;
  nodeEnv: NodeEnv;
  /** Postgres connection URL (secret: never log it). */
  databaseUrl: string;
  /** Google OAuth client IDs accepted as the audience of ID tokens. */
  googleClientIds: string[];
  /** A session expires after this many days without use. */
  sessionIdleDays: number;
  /** A session never lives longer than this many days after sign-in. */
  sessionMaxDays: number;
}

/** The part of the configuration the logger needs. */
export type LoggingConfig = Pick<Config, 'logLevel' | 'nodeEnv'>;

/**
 * Values used when an optional env var is not set (also the fallback for the startup logger).
 * `DATABASE_URL` and `GOOGLE_CLIENT_IDS` are required and have no default.
 */
export const DEFAULT_CONFIG: Omit<Config, 'databaseUrl' | 'googleClientIds'> = {
  port: 3000,
  host: '0.0.0.0',
  logLevel: 'info',
  nodeEnv: 'production',
  sessionIdleDays: 90,
  sessionMaxDays: 365,
};

/** Treats an empty string like an unset variable so the schema default applies (`PORT=` means 3000). */
const emptyToUndefined = (value: unknown): unknown => (value === '' ? undefined : value);

/** The variables the logger needs, parsed on their own so it works when others are invalid. */
const loggingEnvSchema = z.object({
  LOG_LEVEL: z.preprocess(emptyToUndefined, z.enum(LOG_LEVELS).default(DEFAULT_CONFIG.logLevel)),
  NODE_ENV: z.preprocess(emptyToUndefined, z.enum(NODE_ENVS).default(DEFAULT_CONFIG.nodeEnv)),
});

/** Comma-separated client IDs; at least one is required. */
const clientIdList = commaSeparatedList().pipe(
  z.array(z.string()).min(1, 'must list at least one client ID'),
);

/**
 * Shape of the environment variables read by the API. Keys are the variable names.
 * Messages must never include the received value: some variables are secrets.
 */
const envSchema = loggingEnvSchema
  .extend({
    PORT: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(65535).default(DEFAULT_CONFIG.port),
    ),
    HOST: z.preprocess(emptyToUndefined, z.string().default(DEFAULT_CONFIG.host)),
    DATABASE_URL: z.preprocess(
      emptyToUndefined,
      z
        .string({ error: 'is required' })
        .regex(POSTGRES_URL_PATTERN, 'must start with postgres:// or postgresql://'),
    ),
    GOOGLE_CLIENT_IDS: z.preprocess(emptyToUndefined, clientIdList),
    SESSION_IDLE_DAYS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(365).default(DEFAULT_CONFIG.sessionIdleDays),
    ),
    SESSION_MAX_DAYS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).default(DEFAULT_CONFIG.sessionMaxDays),
    ),
  })
  .refine((env) => env.SESSION_MAX_DAYS >= env.SESSION_IDLE_DAYS, {
    path: ['SESSION_MAX_DAYS'],
    message: 'must be greater than or equal to SESSION_IDLE_DAYS',
  });

/**
 * Reads and validates the configuration from environment variables.
 *
 * @param env - Variable source, `process.env` by default (injectable for tests).
 * @returns The validated configuration with defaults applied.
 * @throws Error naming every invalid variable, without their values.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const data = parseEnvironment(envSchema, env);
  return {
    port: data.PORT,
    host: data.HOST,
    logLevel: data.LOG_LEVEL,
    nodeEnv: data.NODE_ENV,
    databaseUrl: data.DATABASE_URL,
    googleClientIds: data.GOOGLE_CLIENT_IDS,
    sessionIdleDays: data.SESSION_IDLE_DAYS,
    sessionMaxDays: data.SESSION_MAX_DAYS,
  };
}

/**
 * Reads only `LOG_LEVEL` and `NODE_ENV`, for loggers that run outside the app (startup errors).
 *
 * @param env - Variable source, `process.env` by default (injectable for tests).
 * @returns The logger configuration with defaults applied.
 * @throws Error naming `LOG_LEVEL` and/or `NODE_ENV` when invalid.
 */
export function loadLoggingConfig(env: NodeJS.ProcessEnv = process.env): LoggingConfig {
  const data = parseEnvironment(loggingEnvSchema, env);
  return { logLevel: data.LOG_LEVEL, nodeEnv: data.NODE_ENV };
}

function parseEnvironment<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
