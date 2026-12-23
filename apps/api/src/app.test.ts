import { Writable } from 'node:stream';
import Fastify, { type FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { buildApp, type AppDeps } from './app.js';
import type { Config } from './config.js';
import { buildLoggerOptions, genReqId } from './lib/logger.js';

const config = (overrides: Partial<Config> = {}): Config => ({
  port: 3000,
  host: '0.0.0.0',
  logLevel: 'silent',
  nodeEnv: 'production',
  databaseUrl: 'postgres://user:pass@db.invalid:5432/test',
  googleClientIds: ['client-id'],
  sessionIdleDays: 90,
  sessionMaxDays: 365,
  ...overrides,
});

/** No test here queries the database, so an inert handle is enough. */
const deps = (): AppDeps => ({
  db: { db: {} as AppDeps['db']['db'], close: async () => undefined },
  repos: {},
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('buildApp', () => {
  let app: FastifyInstance;

  afterEach(async () => {
    await app.close();
  });

  it('returns a generic 500 JSON without a stack in production', async () => {
    app = buildApp(config(), deps());
    app.get('/boom', async () => {
      throw new Error('secret internals');
    });

    const response = await app.inject({ method: 'GET', url: '/boom' });

    expect(response.statusCode).toBe(500);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.json()).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Internal Server Error',
    });
    expect(response.body).not.toContain('stack');
    expect(response.body).not.toContain('secret internals');
  });

  it('includes the original message but no stack for 5xx outside production', async () => {
    app = buildApp(config({ nodeEnv: 'test' }), deps());
    app.get('/boom', async () => {
      throw new Error('details');
    });

    const body = (await app.inject({ method: 'GET', url: '/boom' })).json();

    expect(body.message).toBe('details');
    expect(body).not.toHaveProperty('stack');
  });

  it('rejects a request failing Zod validation with a safe 400', async () => {
    app = buildApp(config(), deps());
    app
      .withTypeProvider<ZodTypeProvider>()
      .get(
        '/items',
        { schema: { querystring: z.object({ limit: z.coerce.number().int().min(1) }) } },
        async (request) => ({ limit: request.query.limit }),
      );

    const ok = await app.inject({ method: 'GET', url: '/items?limit=5' });
    const bad = await app.inject({ method: 'GET', url: '/items?limit=abc' });

    expect(ok.json()).toEqual({ limit: 5 });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    expect(bad.body).not.toContain('stack');
  });

  it('keeps the message of a 4xx error', async () => {
    app = buildApp(config(), deps());
    app.get('/bad', async () => {
      throw Object.assign(new Error('bad input'), { statusCode: 400 });
    });

    const response = await app.inject({ method: 'GET', url: '/bad' });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: 'bad input',
    });
  });

  it('answers 401 as a client error with its own message', async () => {
    app = buildApp(config(), deps());
    app.get('/private', async () => {
      throw Object.assign(new Error('no token'), { statusCode: 401 });
    });

    const response = await app.inject({ method: 'GET', url: '/private' });

    expect(response.statusCode).toBe(401);
    expect(response.json().message).toBe('no token');
  });

  it('echoes a valid x-request-id', async () => {
    app = buildApp(config(), deps());

    const response = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'abc-123' },
    });

    expect(response.headers['x-request-id']).toBe('abc-123');
  });

  it.each([
    ['no header', undefined],
    ['an invalid header', 'bad id!'],
  ])('generates a UUID request id for %s', async (_label, header) => {
    app = buildApp(config(), deps());

    const response = await app.inject({
      method: 'GET',
      url: '/health',
      headers: header ? { 'x-request-id': header } : {},
    });

    expect(response.headers['x-request-id']).toMatch(UUID);
  });

  it('returns a JSON 404 with the request id for unknown routes', async () => {
    app = buildApp(config(), deps());

    const response = await app.inject({ method: 'GET', url: '/does-not-exist' });

    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.headers['x-request-id']).toMatch(UUID);
    expect(response.json()).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Route GET /does-not-exist not found',
    });
  });

  it('trusts the proxy: request.ip comes from x-forwarded-for', async () => {
    app = buildApp(config(), deps());
    app.get('/ip', async (request) => ({ ip: request.ip }));

    const response = await app.inject({
      method: 'GET',
      url: '/ip',
      headers: { 'x-forwarded-for': '203.0.113.7' },
    });

    expect(response.json()).toEqual({ ip: '203.0.113.7' });
  });
});

describe('request logging', () => {
  /** Same options and request-id handling as buildApp, with log output captured. */
  async function captureLogs(
    run: (app: FastifyInstance) => Promise<void>,
  ): Promise<Array<Record<string, unknown>>> {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(String(chunk));
        callback();
      },
    });
    const cfg = config({ logLevel: 'info', nodeEnv: 'test' });
    const app = Fastify({
      logger: { ...buildLoggerOptions(cfg), stream },
      requestIdHeader: false,
      genReqId,
    });
    await run(app);
    await app.close();
    return lines.flatMap((chunk) => chunk.split('\n').filter(Boolean)).map((l) => JSON.parse(l));
  }

  it('logs request lines with reqId, service and ISO time', async () => {
    const logs = await captureLogs(async (app) => {
      app.get('/ping', async () => ({ ok: true }));
      await app.inject({ method: 'GET', url: '/ping', headers: { 'x-request-id': 'abc-123' } });
    });

    const line = logs.find((l) => l['reqId'] === 'abc-123');
    expect(line).toMatchObject({ service: 'liftlog-api', env: 'test', reqId: 'abc-123' });
    expect(String(line?.['time'])).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
