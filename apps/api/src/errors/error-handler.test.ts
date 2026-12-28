import { Writable } from 'node:stream';
import Fastify from 'fastify';
import type { NodeEnv } from '../config.js';
import { AppError } from './app-error.js';
import { DbError } from './db-error.js';
import { errorHandlerPlugin } from './error-handler.js';

const query = 'select "id" from "sessions" where "sessions"."token_hash" = $1';

/** A bare app with the handlers, a route that throws `error` and captured logs. */
function setup(error: Error, nodeEnv: NodeEnv = 'test') {
  let logs = '';
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      logs += String(chunk);
      callback();
    },
  });
  const app = Fastify({ logger: { level: 'info', stream } });
  app.register(errorHandlerPlugin, { nodeEnv });
  app.register(async (scope) => {
    scope.get('/fail', async () => {
      throw error;
    });
  });
  const lines = () =>
    logs
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { app, logs: () => logs, lines };
}

describe('errorHandlerPlugin', () => {
  it.each<NodeEnv>(['development', 'test', 'production'])(
    'answers a DbError with a generic 500 and logs its safe fields (%s)',
    async (nodeEnv) => {
      const fields = { code: '23505', table: 'sessions', constraint: 'sessions_key', query };
      const { app, logs, lines } = setup(new DbError(fields), nodeEnv);

      const response = await app.inject({ method: 'GET', url: '/fail' });
      await app.close();

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        statusCode: 500,
        error: 'Internal Server Error',
        message: 'Internal Server Error',
        code: 'INTERNAL_ERROR',
      });
      expect(response.body).not.toContain('select');
      const line = lines().find((entry) => entry['msg'] === 'request failed');
      expect(line).toMatchObject({
        level: 50,
        err: { ...fields, type: 'DbError', message: 'Database query failed' },
      });
      expect(logs()).not.toContain('params');
    },
  );

  it('answers an AppError with its code and asks for a bearer token on 401', async () => {
    const { app, lines } = setup(new AppError(401, 'SESSION_EXPIRED', 'Session expired'));

    const response = await app.inject({ method: 'GET', url: '/fail' });
    await app.close();

    expect(response.json()).toMatchObject({ code: 'SESSION_EXPIRED', message: 'Session expired' });
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(lines().find((entry) => entry['msg'] === 'request rejected')?.['level']).toBe(40);
  });

  it('adds NOT_FOUND to the 404 body', async () => {
    const { app } = setup(new Error('unused'));

    const response = await app.inject({ method: 'GET', url: '/missing' });
    await app.close();

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ code: 'NOT_FOUND' });
  });
});
