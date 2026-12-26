/** Machine-readable `code` values of the error body `{ statusCode, error, message, code }`. */
export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'BAD_REQUEST'
  | 'UNAUTHENTICATED'
  | 'SESSION_EXPIRED'
  | 'GOOGLE_TOKEN_INVALID'
  | 'EMAIL_NOT_VERIFIED'
  | 'NOT_FOUND'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'PAYLOAD_TOO_LARGE'
  | 'UPSTREAM_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'HTTP_ERROR';

/** An expected failure with a fixed HTTP status and error code. Its message reaches clients. */
export class AppError extends Error {
  /**
   * @param statusCode - HTTP status of the response.
   * @param code - Machine-readable code of the response body.
   * @param message - Human-readable message; must not contain secrets or personal data.
   * @param options - Standard error options. A `cause` is logged with the error (never sent to
   *   clients), so it must not contain secrets either.
   */
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'AppError';
  }
}

const CODES_BY_STATUS: Readonly<Record<number, ErrorCode>> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  404: 'NOT_FOUND',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  500: 'INTERNAL_ERROR',
  503: 'UPSTREAM_UNAVAILABLE',
};

/**
 * Picks the error code for a failure that is not an {@link AppError}.
 *
 * @param statusCode - HTTP status of the response.
 * @returns The code of that status, or `HTTP_ERROR` when it has none.
 */
export function codeForStatus(statusCode: number): ErrorCode {
  return CODES_BY_STATUS[statusCode] ?? 'HTTP_ERROR';
}
