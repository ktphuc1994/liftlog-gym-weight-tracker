import { createHash, randomBytes } from 'node:crypto';

/** Shape of a session token: 32 random bytes as unpadded base64url. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Creates a session token (secret: hand it to the client once, never log or store it).
 *
 * @returns A 43-character base64url string with 256 bits of randomness.
 */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Hashes a session token for storage and lookup. No pepper or salt: the input is already random.
 *
 * @param token - Session token.
 * @returns The 32-byte SHA-256 digest.
 */
export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
