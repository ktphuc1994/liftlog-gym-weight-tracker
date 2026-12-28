import { ApiError, apiRequest, NetworkError, REQUEST_TIMEOUT_MS, subscribeToApi } from './client';

const respond = (status: number, body = '') =>
  ({ status, ok: status >= 200 && status < 300, text: () => Promise.resolve(body) }) as Response;

let fetchMock: jest.SpyInstance;
const listener = { onSuccess: jest.fn(), onUnauthorized: jest.fn() };
let unsubscribe: () => void;

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client-id';
  fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, '{"a":1}'));
  unsubscribe = subscribeToApi(listener);
});

afterEach(() => {
  unsubscribe();
  jest.useRealTimers();
});

const sentInit = () => fetchMock.mock.calls[0][1] as RequestInit;

describe('apiRequest', () => {
  it('returns the JSON body of a GET without token or content type', async () => {
    await expect(apiRequest('/x')).resolves.toEqual({ a: 1 });

    expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/x');
    expect(sentInit()).toMatchObject({ method: 'GET', headers: { accept: 'application/json' } });
    expect(sentInit().headers).not.toHaveProperty('authorization');
    expect(sentInit().headers).not.toHaveProperty('content-type');
    expect(sentInit().body).toBeUndefined();
    expect(listener.onSuccess).toHaveBeenCalledTimes(1);
  });

  it('sends the token and a JSON body', async () => {
    await apiRequest('/x', { method: 'POST', body: { b: 2 }, token: 't' });

    expect(sentInit().headers).toMatchObject({
      authorization: 'Bearer t',
      'content-type': 'application/json',
    });
    expect(sentInit().body).toBe('{"b":2}');
  });

  it('returns undefined for 204', async () => {
    fetchMock.mockResolvedValue(respond(204));

    await expect(apiRequest('/x', { method: 'POST', token: 't' })).resolves.toBeUndefined();
    expect(sentInit().headers).not.toHaveProperty('content-type');
  });

  it.each([
    [400, 'VALIDATION_ERROR'],
    [400, 'BAD_REQUEST'],
    [401, 'UNAUTHENTICATED'],
    [401, 'SESSION_EXPIRED'],
    [401, 'GOOGLE_TOKEN_INVALID'],
    [401, 'EMAIL_NOT_VERIFIED'],
    [404, 'NOT_FOUND'],
    [415, 'UNSUPPORTED_MEDIA_TYPE'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [503, 'UPSTREAM_UNAVAILABLE'],
    [500, 'INTERNAL_ERROR'],
    [418, 'HTTP_ERROR'],
  ])('throws an ApiError for %i %s', async (status, code) => {
    fetchMock.mockResolvedValue(
      respond(status, JSON.stringify({ statusCode: status, error: 'E', message: 'msg', code })),
    );

    await expect(apiRequest('/x')).rejects.toMatchObject({
      name: 'ApiError',
      status,
      code,
      message: 'msg',
    });
    expect(listener.onSuccess).not.toHaveBeenCalled();
  });

  it.each(['<html>Bad gateway</html>', '', 'null', '{"other":true}'])(
    'uses HTTP_ERROR for the error body %p',
    async (body) => {
      fetchMock.mockResolvedValue(respond(502, body));

      await expect(apiRequest('/x')).rejects.toEqual(
        new ApiError(502, 'HTTP_ERROR', 'Request failed with status 502'),
      );
    },
  );

  it('rejects a success body that is not JSON', async () => {
    fetchMock.mockResolvedValue(respond(200, '<html>'));

    await expect(apiRequest('/x')).rejects.toMatchObject({ status: 200, code: 'HTTP_ERROR' });
  });

  it('reports a 401 of a request with a token', async () => {
    fetchMock.mockResolvedValue(respond(401));

    await expect(apiRequest('/x', { token: 't' })).rejects.toBeInstanceOf(ApiError);
    expect(listener.onUnauthorized).toHaveBeenCalledWith('t');
  });

  it('does not report a 401 of a request without a token', async () => {
    fetchMock.mockResolvedValue(respond(401));

    await expect(apiRequest('/x')).rejects.toBeInstanceOf(ApiError);
    expect(listener.onUnauthorized).not.toHaveBeenCalled();
  });

  it('throws a NetworkError when fetch fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));

    await expect(apiRequest('/x')).rejects.toBeInstanceOf(NetworkError);
  });

  it('aborts after the timeout and throws a NetworkError', async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
        }),
    );

    const result = expect(apiRequest('/x')).rejects.toBeInstanceOf(NetworkError);
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await result;
  });
});
