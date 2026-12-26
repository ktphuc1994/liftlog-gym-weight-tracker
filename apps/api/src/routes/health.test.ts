import { Writable } from 'node:stream';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { buildApp } from '../app.js';
import { DEFAULT_CONFIG } from '../config.js';
import type { DbHandle } from '../db/client.js';
import type { Repositories } from '../db/repositories/index.js';
import { buildLoggerOptions } from '../lib/logger.js';
import { healthRoutes } from './health.js';

describe('GET /health', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    app = buildApp(
      {
        ...DEFAULT_CONFIG,
        logLevel: 'silent',
        nodeEnv: 'test',
        databaseUrl: 'postgres://user:pass@db.invalid:5432/test',
        googleClientIds: ['client-id'],
      },
      {
        db: { db: {} as DbHandle['db'], close: async () => undefined },
        repos: {} as Repositories,
        verifyGoogleIdToken: jest.fn(),
        now: () => new Date(),
      },
    );
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns 200 with {"status":"ok"} as JSON', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.json()).toEqual({ status: 'ok' });
  });
});

describe('GET /health logging', () => {
  it('writes no request lines at info level, while other routes still do', async () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(String(chunk));
        callback();
      },
    });
    const app = Fastify({
      logger: { ...buildLoggerOptions({ logLevel: 'info', nodeEnv: 'test' }), stream },
    }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.register(healthRoutes);
    // Control route at the default level proves the stream captures request logs.
    app.get('/ping', async () => ({ ok: true }));

    await app.inject({ method: 'GET', url: '/health' });
    await app.inject({ method: 'GET', url: '/ping' });
    await app.close();

    const urls = lines
      .flatMap((chunk) => chunk.split('\n').filter(Boolean))
      .map((l) => JSON.parse(l) as { req?: { url?: string } })
      .map((l) => l.req?.url)
      .filter(Boolean);
    expect(urls).toContain('/ping');
    expect(urls).not.toContain('/health');
  });
});
