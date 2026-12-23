import { loadConfig, loadLoggingConfig } from './config.js';

const required = {
  DATABASE_URL: 'postgres://user:s3cret@db.invalid:5432/liftlog',
  GOOGLE_CLIENT_IDS: 'web-client-id',
};
const load = (env: NodeJS.ProcessEnv = {}) => loadConfig({ ...required, ...env });
const defaults = {
  port: 3000,
  host: '0.0.0.0',
  logLevel: 'info',
  nodeEnv: 'production',
  databaseUrl: required.DATABASE_URL,
  googleClientIds: ['web-client-id'],
  sessionIdleDays: 90,
  sessionMaxDays: 365,
};

describe('loadConfig', () => {
  it('applies defaults when only the required variables are set', () => {
    expect(load()).toEqual(defaults);
  });

  it('treats empty strings as unset', () => {
    expect(
      load({
        PORT: '',
        HOST: '',
        LOG_LEVEL: '',
        NODE_ENV: '',
        SESSION_IDLE_DAYS: '',
        SESSION_MAX_DAYS: '',
      }),
    ).toEqual(defaults);
  });

  it('accepts valid overrides', () => {
    expect(
      load({ PORT: '8080', HOST: '127.0.0.1', LOG_LEVEL: 'debug', NODE_ENV: 'development' }),
    ).toEqual({
      ...defaults,
      port: 8080,
      host: '127.0.0.1',
      logLevel: 'debug',
      nodeEnv: 'development',
    });
  });

  it('accepts the port boundaries 1 and 65535', () => {
    expect(load({ PORT: '1' }).port).toBe(1);
    expect(load({ PORT: '65535' }).port).toBe(65535);
  });

  it.each(['abc', '0', '70000', '-1', '3000.5'])('throws for invalid PORT %s', (port) => {
    expect(() => load({ PORT: port })).toThrow(/PORT/);
  });

  it('throws for an invalid LOG_LEVEL', () => {
    expect(() => load({ LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
  });

  it('throws for an invalid NODE_ENV', () => {
    expect(() => load({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('names every invalid variable in one error', () => {
    let message = '';
    try {
      load({ PORT: 'abc', LOG_LEVEL: 'loud', NODE_ENV: 'staging' });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain('PORT');
    expect(message).toContain('LOG_LEVEL');
    expect(message).toContain('NODE_ENV');
  });

  it('reads process.env by default', () => {
    const original = { ...process.env };
    Object.assign(process.env, required, { PORT: '4000' });
    try {
      expect(loadConfig().port).toBe(4000);
    } finally {
      process.env = original;
    }
  });

  it.each(['DATABASE_URL', 'GOOGLE_CLIENT_IDS'])('requires %s', (name) => {
    expect(() => load({ [name]: undefined })).toThrow(new RegExp(`is required[\\s\\S]*${name}`));
    expect(() => load({ [name]: '' })).toThrow(new RegExp(name));
  });

  it('accepts a postgresql:// DATABASE_URL', () => {
    const url = 'postgresql://user@localhost/liftlog';

    expect(load({ DATABASE_URL: url }).databaseUrl).toBe(url);
  });

  it.each(['mysql://user:s3cret@host/db', 'postgres://', 's3cret'])(
    'rejects DATABASE_URL %s without echoing it',
    (url) => {
      let message = '';
      try {
        load({ DATABASE_URL: url });
      } catch (err) {
        message = (err as Error).message;
      }
      expect(message).toContain('DATABASE_URL');
      expect(message).not.toContain('s3cret');
    },
  );

  it('splits and trims GOOGLE_CLIENT_IDS, dropping empty entries', () => {
    expect(load({ GOOGLE_CLIENT_IDS: ' web , android ,, ' }).googleClientIds).toEqual([
      'web',
      'android',
    ]);
  });

  it('rejects GOOGLE_CLIENT_IDS without any client ID', () => {
    expect(() => load({ GOOGLE_CLIENT_IDS: ' , ' })).toThrow(/GOOGLE_CLIENT_IDS/);
  });

  it('accepts the session day boundaries', () => {
    expect(load({ SESSION_IDLE_DAYS: '1', SESSION_MAX_DAYS: '1' })).toMatchObject({
      sessionIdleDays: 1,
      sessionMaxDays: 1,
    });
    expect(load({ SESSION_IDLE_DAYS: '365' }).sessionIdleDays).toBe(365);
  });

  it.each(['0', '366', '1.5', 'abc'])('throws for invalid SESSION_IDLE_DAYS %s', (days) => {
    expect(() => load({ SESSION_IDLE_DAYS: days })).toThrow(/SESSION_IDLE_DAYS/);
  });

  it.each(['0', '1.5', 'abc'])('throws for invalid SESSION_MAX_DAYS %s', (days) => {
    expect(() => load({ SESSION_MAX_DAYS: days })).toThrow(/SESSION_MAX_DAYS/);
  });

  it('throws when SESSION_MAX_DAYS is below SESSION_IDLE_DAYS', () => {
    expect(() => load({ SESSION_IDLE_DAYS: '30', SESSION_MAX_DAYS: '29' })).toThrow(
      /greater than or equal to SESSION_IDLE_DAYS[\s\S]*SESSION_MAX_DAYS/,
    );
  });
});

describe('loadLoggingConfig', () => {
  it('needs none of the other variables', () => {
    expect(loadLoggingConfig({ LOG_LEVEL: 'debug', PORT: 'abc' })).toEqual({
      logLevel: 'debug',
      nodeEnv: 'production',
    });
  });

  it('throws for an invalid logging variable', () => {
    expect(() => loadLoggingConfig({ LOG_LEVEL: 'loud' })).toThrow(/LOG_LEVEL/);
  });
});
