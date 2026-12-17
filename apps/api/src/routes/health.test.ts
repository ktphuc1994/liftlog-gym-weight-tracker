import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';

describe('GET /health', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    app = buildApp({ port: 3000, host: '0.0.0.0', logLevel: 'silent', nodeEnv: 'test' });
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
