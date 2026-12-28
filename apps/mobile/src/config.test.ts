import { ConfigError, loadConfig } from './config';
import type * as ConfigModule from './config';

const original = { ...process.env };

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client-id';
});

afterAll(() => {
  process.env = original;
});

describe('loadConfig', () => {
  it('returns the configured values', () => {
    expect(loadConfig()).toEqual({ apiUrl: 'http://api.test', googleWebClientId: 'web-client-id' });
  });

  it('trims whitespace and trailing slashes', () => {
    process.env.EXPO_PUBLIC_API_URL = ' http://api.test// ';
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = ' web-client-id ';

    expect(loadConfig()).toEqual({ apiUrl: 'http://api.test', googleWebClientId: 'web-client-id' });
  });

  it('names a missing variable', () => {
    delete process.env.EXPO_PUBLIC_API_URL;

    expect(() => loadConfig()).toThrow(new ConfigError(['EXPO_PUBLIC_API_URL']));
  });

  it('names every blank variable', () => {
    process.env.EXPO_PUBLIC_API_URL = '/';
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = '  ';

    expect(() => loadConfig()).toThrow(
      'Missing configuration: EXPO_PUBLIC_API_URL, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID',
    );
  });

  it('treats an unset client ID as missing', () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

    expect(() => loadConfig()).toThrow('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
  });
});

describe('getConfig', () => {
  let config: typeof ConfigModule;

  beforeEach(() => {
    // A fresh module per test: the result is kept per module instance.
    jest.resetModules();
    config = jest.requireActual('./config');
  });

  it('reads once and keeps the result', () => {
    const first = config.getConfig();
    process.env.EXPO_PUBLIC_API_URL = 'http://other.test';

    expect(config.getConfig()).toBe(first);
    expect(first.apiUrl).toBe('http://api.test');
  });

  it('does not keep a failed load', () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    expect(() => config.getConfig()).toThrow(new config.ConfigError(['EXPO_PUBLIC_API_URL']));

    process.env.EXPO_PUBLIC_API_URL = 'http://api.test';

    expect(config.getConfig().apiUrl).toBe('http://api.test');
  });
});
