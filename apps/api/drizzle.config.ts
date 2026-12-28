import { defineConfig } from 'drizzle-kit';
import { readDatabaseUrl } from './src/db/env-file.js';

/** drizzle-kit config for the local database: `DATABASE_URL` comes from `.env` only. */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: readDatabaseUrl('.env') },
});
