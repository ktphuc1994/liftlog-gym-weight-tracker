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

function isOneOf<T extends string>(allowed: readonly T[], value: string): value is T {
  return (allowed as readonly string[]).includes(value);
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw === '') return DEFAULT_CONFIG.port;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT "${raw}": expected an integer between 1 and 65535`);
  }
  return port;
}

function parseEnum<T extends string>(
  name: string,
  raw: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  if (raw === undefined || raw === '') return fallback;
  if (!isOneOf(allowed, raw)) {
    throw new Error(`Invalid ${name} "${raw}": expected one of ${allowed.join(', ')}`);
  }
  return raw;
}

/**
 * Reads and validates the configuration from environment variables.
 *
 * @param env - Variable source, `process.env` by default (injectable for tests).
 * @returns The validated configuration with defaults applied.
 * @throws Error when `PORT`, `LOG_LEVEL` or `NODE_ENV` has an invalid value.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: parsePort(env['PORT']),
    host: env['HOST'] || DEFAULT_CONFIG.host,
    logLevel: parseEnum('LOG_LEVEL', env['LOG_LEVEL'], LOG_LEVELS, DEFAULT_CONFIG.logLevel),
    nodeEnv: parseEnum('NODE_ENV', env['NODE_ENV'], NODE_ENVS, DEFAULT_CONFIG.nodeEnv),
  };
}
