import fp from 'fastify-plugin';
import type { DbHandle } from '../db/client.js';
import type { Repositories } from '../db/repositories/index.js';

declare module 'fastify' {
  interface FastifyInstance {
    repos: Repositories;
  }
}

/** Dependencies handed to {@link dbPlugin}. */
export interface DbPluginOptions {
  db: DbHandle;
  repos: Repositories;
}

/**
 * Decorates `app.repos` for every route and closes the database when the app closes. The database
 * itself is not decorated, so routes can reach it only through the repositories.
 *
 * @param app - Fastify instance (not encapsulated, thanks to `fastify-plugin`).
 * @param options - Injected database handle and repositories.
 */
export const dbPlugin = fp<DbPluginOptions>(
  async (app, { db, repos }) => {
    app.decorate('repos', repos);
    app.addHook('onClose', async () => {
      await db.close();
    });
  },
  { name: 'liftlog-db' },
);
