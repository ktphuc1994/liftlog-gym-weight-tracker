import { defineConfig } from 'drizzle-kit';
import { readDatabaseUrl } from './src/db/env-file.js';

/**
 * drizzle-kit config for the VPS database (through an SSH tunnel): `DATABASE_URL` comes from
 * `.env.vps` only, with no fallback to `.env`.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: readDatabaseUrl('.env.vps') },
});
