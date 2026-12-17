import { z } from 'zod';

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
}

/** Values used when an env var is not set (also the fallback for the startup logger). */
export const DEFAULT_CONFIG: Config = {
  port: 3000,
  host: '0.0.0.0',
  logLevel: 'info',
  nodeEnv: 'production',
};

/** Treats an empty string like an unset variable so the schema default applies (`PORT=` means 3000). */
const emptyToUndefined = (value: unknown): unknown => (value === '' ? undefined : value);

/** Shape of the environment variables read by the API. Keys are the variable names. */
const envSchema = z.object({
  PORT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(65535).default(DEFAULT_CONFIG.port),
  ),
  HOST: z.preprocess(emptyToUndefined, z.string().default(DEFAULT_CONFIG.host)),
  LOG_LEVEL: z.preprocess(emptyToUndefined, z.enum(LOG_LEVELS).default(DEFAULT_CONFIG.logLevel)),
  NODE_ENV: z.preprocess(emptyToUndefined, z.enum(NODE_ENVS).default(DEFAULT_CONFIG.nodeEnv)),
});

/**
 * Reads and validates the configuration from environment variables.
 *
 * @param env - Variable source, `process.env` by default (injectable for tests).
 * @returns The validated configuration with defaults applied.
 * @throws Error naming every invalid variable (`PORT`, `LOG_LEVEL`, `NODE_ENV`).
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  const { PORT, HOST, LOG_LEVEL, NODE_ENV } = result.data;
  return { port: PORT, host: HOST, logLevel: LOG_LEVEL, nodeEnv: NODE_ENV };
}
