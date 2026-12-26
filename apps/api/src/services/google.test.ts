import { dirname } from 'node:path';
import { OAuth2Client } from 'google-auth-library';
import { createGoogleIdTokenVerifier } from './google.js';

const payload = {
  sub: 'sub-1',
  email: 'a@example.com',
  email_verified: true,
  name: 'Ann',
  picture: 'https://example.com/a.png',
};

const invalid = { statusCode: 401, code: 'GOOGLE_TOKEN_INVALID' };
const unavailable = { statusCode: 503, code: 'UPSTREAM_UNAVAILABLE' };

/** Replaces the library's verification with `behaviour`. */
function mockVerify(behaviour: () => Promise<unknown>) {
  return jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockImplementation(behaviour as never);
}

const ticket = (claims: unknown) => async () => ({ getPayload: () => claims });
const failure = (message: string) => async () => {
  throw new Error(message);
};

const verify = () => createGoogleIdTokenVerifier({ clientIds: ['web-client'] })('id-token');

describe('createGoogleIdTokenVerifier', () => {
  it('returns the claims and asks for the configured audiences', async () => {
    const spy = mockVerify(ticket(payload));

    await expect(verify()).resolves.toEqual({
      subject: 'sub-1',
      email: 'a@example.com',
      emailVerified: true,
      name: 'Ann',
      picture: 'https://example.com/a.png',
    });
    expect(spy).toHaveBeenCalledWith({ idToken: 'id-token', audience: ['web-client'] });
  });

  it('reports missing optional claims as null and unverified', async () => {
    mockVerify(ticket({ sub: 'sub-1' }));

    await expect(verify()).resolves.toEqual({
      subject: 'sub-1',
      email: null,
      emailVerified: false,
      name: null,
      picture: null,
    });
  });

  it.each([
    ['a wrong audience', 'Wrong recipient, payload audience != requiredAudience'],
    ['an expired token', 'Token used too late, 2 > 1: {"email":"a@example.com"}'],
    ['a bad signature', 'Invalid token signature: SECRET-ID-TOKEN'],
  ])('rejects %s without the library message', async (_label, message) => {
    mockVerify(failure(message));

    const error = await verify().catch((caught: unknown) => caught);

    expect(error).toMatchObject({ ...invalid, message: 'Invalid Google ID token' });
    expect((error as Error).cause).toBeUndefined();
  });

  it.each([
    ['no payload', undefined],
    ['no subject', { email: 'a@example.com' }],
  ])('rejects a ticket with %s', async (_label, claims) => {
    mockVerify(ticket(claims));

    await expect(verify()).rejects.toMatchObject(invalid);
  });

  it('reports a failed certificate download as unavailable', async () => {
    mockVerify(failure('Failed to retrieve verification certificates: connect ETIMEDOUT'));

    await expect(verify()).rejects.toMatchObject({
      ...unavailable,
      cause: {
        message: 'Failed to retrieve verification certificates: connect ETIMEDOUT',
      },
    });
  });

  it('gives up after the timeout', async () => {
    jest.useFakeTimers();
    try {
      mockVerify(() => new Promise(() => undefined));

      const result = expect(verify()).rejects.toMatchObject({
        ...unavailable,
        cause: { message: 'Google verification timed out after 5000 ms' },
      });
      await jest.advanceTimersByTimeAsync(5000);

      await result;
    } finally {
      // Restored even when the assertion fails, so later tests keep real timers.
      jest.useRealTimers();
    }
  });

  // Guards the message the verifier relies on: the real library with a failing HTTP client.
  it('reports a network error of the real library as unavailable', async () => {
    const gaxios = require.resolve('gaxios', {
      paths: [dirname(require.resolve('google-auth-library'))],
    });
    const { Gaxios } = jest.requireActual<{
      Gaxios: { prototype: { request: () => Promise<unknown> } };
    }>(gaxios);
    const request = jest
      .spyOn(Gaxios.prototype, 'request')
      .mockRejectedValue(new Error('getaddrinfo ENOTFOUND www.googleapis.com'));

    const error = await verify().catch((caught: unknown) => caught);

    expect(error).toMatchObject(unavailable);
    expect(String((error as Error).cause)).toContain('ENOTFOUND');
    expect(request).toHaveBeenCalled();
  });
});
