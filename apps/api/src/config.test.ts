import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('applies defaults for an empty environment', () => {
    expect(loadConfig({})).toEqual({
      port: 3000,
      host: '0.0.0.0',
      logLevel: 'info',
      nodeEnv: 'production',
    });
  });

  it('treats empty strings as unset', () => {
    expect(loadConfig({ PORT: '', HOST: '', LOG_LEVEL: '', NODE_ENV: '' })).toEqual({
      port: 3000,
      host: '0.0.0.0',
      logLevel: 'info',
      nodeEnv: 'production',
    });
  });

  it('accepts valid overrides', () => {
    expect(
      loadConfig({ PORT: '8080', HOST: '127.0.0.1', LOG_LEVEL: 'debug', NODE_ENV: 'development' }),
    ).toEqual({ port: 8080, host: '127.0.0.1', logLevel: 'debug', nodeEnv: 'development' });
  });

  it('accepts the port boundaries 1 and 65535', () => {
    expect(loadConfig({ PORT: '1' }).port).toBe(1);
    expect(loadConfig({ PORT: '65535' }).port).toBe(65535);
  });

  it.each(['abc', '0', '70000', '-1', '3000.5'])('throws for invalid PORT %s', (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
  });

  it('throws for an invalid LOG_LEVEL', () => {
    expect(() => loadConfig({ LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
  });

  it('throws for an invalid NODE_ENV', () => {
    expect(() => loadConfig({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('names every invalid variable in one error', () => {
    let message = '';
    try {
      loadConfig({ PORT: 'abc', LOG_LEVEL: 'loud', NODE_ENV: 'staging' });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain('PORT');
    expect(message).toContain('LOG_LEVEL');
    expect(message).toContain('NODE_ENV');
  });

  it('reads process.env by default', () => {
    const original = process.env['PORT'];
    process.env['PORT'] = '4000';
    try {
      expect(loadConfig().port).toBe(4000);
    } finally {
      if (original === undefined) delete process.env['PORT'];
      else process.env['PORT'] = original;
    }
  });
});
