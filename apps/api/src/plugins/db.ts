import fp from 'fastify-plugin';
import type { DbHandle } from '../db/client.js';
import type { Repositories } from '../db/repositories/index.js';

declare module 'fastify' {
  interface FastifyInstance {
    db: DbHandle;
    repos: Repositories;
  }
}

/** Dependencies handed to {@link dbPlugin}. */
export interface DbPluginOptions {
  db: DbHandle;
  repos: Repositories;
}

/**
 * Decorates `app.db` and `app.repos` for every route and closes the database when the app closes.
 *
 * @param app - Fastify instance (not encapsulated, thanks to `fastify-plugin`).
 * @param options - Injected database handle and repositories.
 */
export const dbPlugin = fp<DbPluginOptions>(
  async (app, { db, repos }) => {
    app.decorate('db', db);
    app.decorate('repos', repos);
    app.addHook('onClose', async () => {
      await db.close();
    });
  },
  { name: 'liftlog-db' },
);
