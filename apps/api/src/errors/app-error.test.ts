import { AppError, codeForStatus } from './app-error.js';

describe('AppError', () => {
  it('carries the status, code and message', () => {
    expect(new AppError(401, 'SESSION_EXPIRED', 'Session expired')).toMatchObject({
      name: 'AppError',
      statusCode: 401,
      code: 'SESSION_EXPIRED',
      message: 'Session expired',
    });
  });
});

describe('codeForStatus', () => {
  it.each([
    [400, 'BAD_REQUEST'],
    [401, 'UNAUTHENTICATED'],
    [404, 'NOT_FOUND'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [415, 'UNSUPPORTED_MEDIA_TYPE'],
    [500, 'INTERNAL_ERROR'],
    [503, 'UPSTREAM_UNAVAILABLE'],
    [418, 'HTTP_ERROR'],
    [502, 'HTTP_ERROR'],
  ])('maps %i to %s', (status, code) => {
    expect(codeForStatus(status)).toBe(code);
  });
});
