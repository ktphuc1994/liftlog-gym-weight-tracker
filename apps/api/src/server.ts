import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/client.js';
import { createRepositories } from './db/repositories/index.js';
import { createLogger } from './lib/logger.js';
import { createGoogleIdTokenVerifier } from './services/google.js';

/**
 * Starts the API and wires graceful shutdown on SIGTERM/SIGINT.
 * Exits with code 1 when the configuration is invalid or listening/closing fails.
 */
async function main(): Promise<void> {
  let app: ReturnType<typeof buildApp>;
  let config: ReturnType<typeof loadConfig>;
  try {
    config = loadConfig();
    const db = createDb(config.databaseUrl);
    app = buildApp(config, {
      db,
      repos: createRepositories(db.db),
      verifyGoogleIdToken: createGoogleIdTokenVerifier({ clientIds: config.googleClientIds }),
      now: () => new Date(),
    });
  } catch (err) {
    // The app does not exist yet, so report through the standalone logger.
    createLogger({ component: 'startup' }).error({ err }, 'failed to start');
    process.exit(1);
  }

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'shutting down');
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'error while shutting down');
      process.exit(1);
    }
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  try {
    await app.listen({ port: config.port, host: config.host });
  } catch (err) {
    app.log.error({ err }, 'failed to listen');
    process.exit(1);
  }
}

void main();
