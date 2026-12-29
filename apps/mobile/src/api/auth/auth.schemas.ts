import { z } from 'zod';

// Types of the auth API contract. The app declares its own copy: there is no shared package.

/** The signed-in user as the API returns it. Unknown fields are dropped. */
export const userDtoSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  // Any string: the app does not act on providers, so a provider added to the API later must not
  // make this app version reject the user.
  providers: z.array(z.string()),
  createdAt: z.iso.datetime(),
});

/** See {@link userDtoSchema}. */
export type UserDto = z.infer<typeof userDtoSchema>;

/** The part of the user kept on the device. */
export const userSnapshotSchema = userDtoSchema.pick({
  id: true,
  email: true,
  displayName: true,
  avatarUrl: true,
});

/** See {@link userSnapshotSchema}. */
export type UserSnapshot = z.infer<typeof userSnapshotSchema>;

/** Response of `POST /auth/google`. */
export const loginResponseSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.iso.datetime(),
  user: userDtoSchema,
});

/** See {@link loginResponseSchema}. */
export type LoginResponse = z.infer<typeof loginResponseSchema>;

/**
 * Drops everything but the snapshot fields.
 *
 * @param user - A user with at least those fields.
 * @returns The snapshot.
 */
export function toUserSnapshot({ id, email, displayName, avatarUrl }: UserSnapshot): UserSnapshot {
  return { id, email, displayName, avatarUrl };
}
