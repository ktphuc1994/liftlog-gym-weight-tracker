import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { POSTGRES_URL_PATTERN } from './postgres-url.js';

/**
 * Reads `DATABASE_URL` from an env file, for the drizzle-kit configs only.
 *
 * The shell environment is deliberately ignored, so an exported `DATABASE_URL` can never send a
 * migration to the wrong database (`process.loadEnvFile` would keep the shell value).
 *
 * @param fileName - Env file, resolved against the working directory (`apps/api` for pnpm scripts).
 * @returns The `postgres://` or `postgresql://` URL found in the file.
 * @throws Error naming the file, never the value, when the file cannot be read, has no
 * `DATABASE_URL` or holds a value that is not a Postgres URL.
 */
export function readDatabaseUrl(fileName: string): string {
  const path = resolve(process.cwd(), fileName);
  let content: string;
  try {
    content = readFileSync(path, 'utf8');
  } catch (err) {
    throw new Error(`Cannot read env file ${path}`, { cause: err });
  }

  const url = parseEnv(content)['DATABASE_URL'];
  if (!url) {
    throw new Error(`DATABASE_URL is missing or empty in ${path}`);
  }
  if (!POSTGRES_URL_PATTERN.test(url)) {
    throw new Error(`DATABASE_URL in ${path} must start with postgres:// or postgresql://`);
  }
  return url;
}
