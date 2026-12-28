import { OAuth2Client } from 'google-auth-library';
import { AppError } from '../errors/index.js';

/** How long a verification, including the certificate download, may take. */
export const GOOGLE_VERIFY_TIMEOUT_MS = 5000;

/**
 * How `google-auth-library` starts the message of a failed certificate download. It is the only
 * way to tell an outage from a bad token: both reach the caller as plain errors.
 */
const CERTIFICATE_FETCH_FAILURE = 'Failed to retrieve verification certificates';

/** The claims of a verified Google ID token that the API uses. */
export interface GoogleClaims {
  subject: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

/**
 * Verifies a Google ID token (signature, issuer, expiry, audience).
 *
 * @throws AppError 401 `GOOGLE_TOKEN_INVALID` for a token that fails verification, 503
 * `UPSTREAM_UNAVAILABLE` when Google's certificates cannot be fetched in time.
 */
export type GoogleIdTokenVerifier = (idToken: string) => Promise<GoogleClaims>;

/** Settings of the verifier. */
export interface GoogleVerifierOptions {
  /** Accepted audiences; must not be empty. */
  clientIds: string[];
  timeoutMs?: number;
}

// Token checks fail with messages that can quote the token and its claims, so they are never
// passed on. Outages keep their network error as `cause` so the log shows why; it never holds
// token text.
const invalidToken = () => new AppError(401, 'GOOGLE_TOKEN_INVALID', 'Invalid Google ID token');
const unavailable = (cause: Error) =>
  new AppError(503, 'UPSTREAM_UNAVAILABLE', 'Google sign-in is temporarily unavailable', {
    cause,
  });

/**
 * Creates a verifier backed by `google-auth-library`, which caches Google's certificates.
 *
 * @param options - Accepted client IDs and timeout.
 * @returns The verifier.
 */
export function createGoogleIdTokenVerifier({
  clientIds,
  timeoutMs = GOOGLE_VERIFY_TIMEOUT_MS,
}: GoogleVerifierOptions): GoogleIdTokenVerifier {
  const client = new OAuth2Client({ transporterOptions: { timeout: timeoutMs } });

  return async (idToken) => {
    let timer: NodeJS.Timeout | undefined;
    // The transporter timeout applies to each retry, so the whole call has its own limit.
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(unavailable(new Error(`Google verification timed out after ${timeoutMs} ms`))),
        timeoutMs,
      );
    });
    const verification = async () => {
      try {
        const ticket = await client.verifyIdToken({ idToken, audience: clientIds });
        return ticket.getPayload();
      } catch (error) {
        const outage =
          error instanceof Error && error.message.startsWith(CERTIFICATE_FETCH_FAILURE);
        throw outage ? unavailable(error) : invalidToken();
      }
    };

    try {
      const payload = await Promise.race([verification(), deadline]);
      if (!payload?.sub) throw invalidToken();
      return {
        subject: payload.sub,
        email: payload.email ?? null,
        emailVerified: payload.email_verified === true,
        name: payload.name ?? null,
        picture: payload.picture ?? null,
      };
    } finally {
      clearTimeout(timer);
    }
  };
}
