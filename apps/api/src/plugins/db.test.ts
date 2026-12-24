import Fastify from 'fastify';
import { buildApp } from '../app.js';
import { DEFAULT_CONFIG, type Config } from '../config.js';
import type { DbHandle } from '../db/client.js';
import type { Repositories } from '../db/repositories/index.js';
import { dbPlugin } from './db.js';

const repos = {} as Repositories;

const fakeHandle = (): DbHandle => ({
  db: {} as DbHandle['db'],
  close: jest.fn(async () => undefined),
});

describe('dbPlugin', () => {
  it('decorates the root instance and closes the database with the app', async () => {
    const db = fakeHandle();
    const app = Fastify();
    app.register(dbPlugin, { db, repos });
    await app.ready();

    expect(app.db).toBe(db);
    expect(app.repos).toBe(repos);
    expect(db.close).not.toHaveBeenCalled();

    await app.close();

    expect(db.close).toHaveBeenCalledTimes(1);
  });

  it('is registered by buildApp with the injected dependencies', async () => {
    const db = fakeHandle();
    const config: Config = {
      ...DEFAULT_CONFIG,
      logLevel: 'silent',
      databaseUrl: 'postgres://user:pass@db.invalid:5432/test',
      googleClientIds: ['client-id'],
    };
    const app = buildApp(config, { db, repos, now: () => new Date() });
    await app.ready();

    expect(app.db).toBe(db);

    await app.close();

    expect(db.close).toHaveBeenCalledTimes(1);
  });
});
