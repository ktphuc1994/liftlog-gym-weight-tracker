import { ApiError, apiRequest } from '../client';
import {
  loginResponseSchema,
  userDtoSchema,
  type LoginResponse,
  type UserDto,
} from './auth.schemas';

const unexpectedResponse = () => new ApiError(200, 'HTTP_ERROR', 'Unexpected response');

/**
 * Exchanges a Google ID token for a session (`POST /auth/google`).
 *
 * @param idToken - Google ID token.
 * @returns Session token, expiry and user.
 * @throws `ApiError` or `NetworkError`.
 */
export async function loginWithGoogle(idToken: string): Promise<LoginResponse> {
  const data = await apiRequest('/auth/google', { method: 'POST', body: { idToken } });
  const result = loginResponseSchema.safeParse(data);
  if (!result.success) throw unexpectedResponse();
  return result.data;
}

/**
 * Ends this session on the server (`POST /auth/logout`).
 *
 * @param token - Session token.
 * @throws `ApiError` or `NetworkError`.
 */
export async function logout(token: string): Promise<void> {
  await apiRequest('/auth/logout', { method: 'POST', token });
}

/**
 * Ends every session of the user (`POST /auth/logout-all`).
 *
 * @param token - Session token.
 * @throws `ApiError` or `NetworkError`.
 */
export async function logoutAll(token: string): Promise<void> {
  await apiRequest('/auth/logout-all', { method: 'POST', token });
}

/**
 * Returns the signed-in user (`GET /me`).
 *
 * @param token - Session token.
 * @returns The user.
 * @throws `ApiError` or `NetworkError`.
 */
export async function getMe(token: string): Promise<UserDto> {
  const result = userDtoSchema.safeParse(await apiRequest('/me', { token }));
  if (!result.success) throw unexpectedResponse();
  return result.data;
}

/**
 * Deletes the account (`DELETE /me`).
 *
 * @param token - Session token.
 * @throws `ApiError` or `NetworkError`.
 */
export async function deleteMe(token: string): Promise<void> {
  await apiRequest('/me', { method: 'DELETE', token });
}
