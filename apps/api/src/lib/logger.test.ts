import type { IncomingMessage } from 'node:http';
import { Writable } from 'node:stream';
import { pino, stdTimeFunctions } from 'pino';
import { DEFAULT_CONFIG, type LoggingConfig } from '../config.js';
import { buildLoggerOptions, createLogger, genReqId } from './logger.js';

const testConfig: LoggingConfig = { ...DEFAULT_CONFIG, logLevel: 'info', nodeEnv: 'test' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const reqWith = (id?: string | string[]): IncomingMessage =>
  ({ headers: id === undefined ? {} : { 'x-request-id': id } }) as unknown as IncomingMessage;

describe('buildLoggerOptions', () => {
  it('follows the configured level', () => {
    expect(buildLoggerOptions({ ...testConfig, logLevel: 'debug' }).level).toBe('debug');
    expect(buildLoggerOptions(testConfig).level).toBe('info');
  });

  it('redacts headers, the request body, passwords and tokens', () => {
    expect(buildLoggerOptions(testConfig).redact).toEqual({
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.body',
        '*.password',
        '*.idToken',
        '*.token',
        '*.tokenHash',
        'token',
        'idToken',
        'tokenHash',
      ],
      censor: '[REDACTED]',
    });
  });

  it.each(['token', 'idToken', 'tokenHash'])('writes no value of a %s field', (key) => {
    let output = '';
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        output += String(chunk);
        callback();
      },
    });
    const logger = pino(buildLoggerOptions(testConfig), stream);

    logger.info({ [key]: 'SECRET-TOP', nested: { [key]: 'SECRET-NESTED' } });

    expect(output).not.toContain('SECRET');
    expect(JSON.parse(output)).toMatchObject({ [key]: '[REDACTED]' });
  });

  it('sets service and env base fields and ISO time', () => {
    const options = buildLoggerOptions({ ...testConfig, nodeEnv: 'production' });

    expect(options.base).toEqual({ service: 'liftlog-api', env: 'production' });
    expect(options.timestamp).toBe(stdTimeFunctions.isoTime);
    expect(stdTimeFunctions.isoTime()).toMatch(/^,"time":"\d{4}-\d{2}-\d{2}T[\d:.]+Z"$/);
  });

  it('uses the pino-pretty transport only in development', () => {
    expect(buildLoggerOptions({ ...testConfig, nodeEnv: 'development' }).transport).toMatchObject({
      target: 'pino-pretty',
    });
    expect(buildLoggerOptions({ ...testConfig, nodeEnv: 'production' }).transport).toBeUndefined();
    expect(buildLoggerOptions(testConfig).transport).toBeUndefined();
  });
});

describe('genReqId', () => {
  it('returns a valid incoming x-request-id', () => {
    expect(genReqId(reqWith('abc-123'))).toBe('abc-123');
    expect(genReqId(reqWith('a'.repeat(128)))).toBe('a'.repeat(128));
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['too long', 'a'.repeat(129)],
    ['invalid characters', 'abc 123\nINJECT'],
    ['an array', ['a', 'b']],
  ])('generates a UUID when the header is %s', (_label, value) => {
    expect(genReqId(reqWith(value))).toMatch(UUID);
  });
});

describe('createLogger', () => {
  it('includes the given bindings', () => {
    const logger = createLogger({ component: 'x' }, testConfig);

    expect(logger.bindings()).toMatchObject({ component: 'x', service: 'liftlog-api' });
  });

  it('defaults bindings and falls back to the environment config', () => {
    expect(createLogger(undefined, testConfig).bindings()).toMatchObject({
      service: 'liftlog-api',
    });
    expect(createLogger().level).toBeDefined();
  });

  it('honours LOG_LEVEL when the database variables are missing', () => {
    const original = { level: process.env['LOG_LEVEL'], url: process.env['DATABASE_URL'] };
    process.env['LOG_LEVEL'] = 'trace';
    delete process.env['DATABASE_URL'];
    try {
      expect(createLogger().level).toBe('trace');
    } finally {
      if (original.level === undefined) delete process.env['LOG_LEVEL'];
      else process.env['LOG_LEVEL'] = original.level;
      if (original.url !== undefined) process.env['DATABASE_URL'] = original.url;
    }
  });

  it('falls back to defaults when the environment is invalid', () => {
    const original = process.env['LOG_LEVEL'];
    process.env['LOG_LEVEL'] = 'bogus';
    try {
      expect(createLogger().level).toBe(DEFAULT_CONFIG.logLevel);
    } finally {
      if (original === undefined) delete process.env['LOG_LEVEL'];
      else process.env['LOG_LEVEL'] = original;
    }
  });
});
