import { getConfig } from '../config';

/** Longest a request may take, body included. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** Error body of the API. */
export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  code: string;
}

/** The API answered, but not with a usable success response. */
export class ApiError extends Error {
  /**
   * @param status - HTTP status.
   * @param code - `code` of the error body, or `HTTP_ERROR` when there is none.
   * @param message - Message of the error body, or a generic one.
   */
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** No response: connection failure or timeout. */
export class NetworkError extends Error {
  /** @param options - Standard error options. */
  constructor(options?: ErrorOptions) {
    super('The server could not be reached', options);
    this.name = 'NetworkError';
  }
}

/** Options of {@link apiRequest}. */
export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  /** Sent as JSON. Leave out for a request without a body. */
  body?: unknown;
  /** Session token, sent as a Bearer token. */
  token?: string;
}

/** Observes the outcome of every API call. */
export interface ApiListener {
  /** A call got a success status. */
  onSuccess: () => void;
  /** A call made with a session token got a 401; receives that token. */
  onUnauthorized: (token: string) => void;
}

const listeners = new Set<ApiListener>();

/**
 * Subscribes to API call outcomes.
 *
 * @param listener - Callbacks.
 * @returns A function that removes the subscription.
 */
export function subscribeToApi(listener: ApiListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function toApiError(status: number, text: string): ApiError {
  const parsed = parseJson(text);
  // A proxy can answer with HTML or other JSON, so no field of the body is assumed.
  const body = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Partial<ErrorBody>;
  return new ApiError(
    status,
    typeof body.code === 'string' ? body.code : 'HTTP_ERROR',
    typeof body.message === 'string' ? body.message : `Request failed with status ${status}`,
  );
}

/**
 * Calls the API.
 *
 * @param path - Path starting with `/`.
 * @param options - Method, JSON body and session token.
 * @returns The parsed JSON body, or `undefined` when the response has none.
 * @throws {@link ApiError} on an error status or a success body that is not JSON,
 * {@link NetworkError} on a connection failure or timeout, `ConfigError` when not configured.
 */
export async function apiRequest(
  path: string,
  { method = 'GET', body, token }: ApiRequestOptions = {},
): Promise<unknown> {
  const headers: Record<string, string> = { accept: 'application/json' };
  // The API rejects `content-type: application/json` with an empty body.
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;

  const url = `${getConfig().apiUrl}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    text = await response.text();
  } catch (cause) {
    throw new NetworkError({ cause });
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok && response.status === 401 && token) {
    listeners.forEach((listener) => listener.onUnauthorized(token));
  }
  if (!response.ok) {
    throw toApiError(response.status, text);
  }

  let data: unknown;
  if (text) {
    data = parseJson(text);
    if (data === undefined) {
      throw new ApiError(response.status, 'HTTP_ERROR', 'The response is not JSON');
    }
  }
  listeners.forEach((listener) => listener.onSuccess());
  return data;
}
