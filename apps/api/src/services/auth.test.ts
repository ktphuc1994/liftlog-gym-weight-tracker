import type { UserRepository } from '../db/repositories/users.js';
import { DbError } from '../errors/index.js';
import { createAuthService } from './auth.js';
import type { GoogleClaims } from './google.js';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const claims: GoogleClaims = {
  subject: 'sub-1',
  email: 'a@example.com',
  emailVerified: true,
  name: 'Ann',
  picture: null,
};
const key = { provider: 'google', subject: 'sub-1' };
const profile = { email: 'a@example.com', displayName: 'Ann', avatarUrl: null };
const identity = { id: 'identity-1', userId: 'user-1' };
const duplicate = () =>
  new DbError({ code: '23505', constraint: 'identities_provider_subject_unique' });

function setup(verified: Partial<GoogleClaims> = {}) {
  const users = {
    findIdentity: jest.fn<ReturnType<UserRepository['findIdentity']>, []>(),
    createWithIdentity: jest.fn(async () => 'user-1'),
    recordLogin: jest.fn(async () => undefined),
    findById: jest.fn<ReturnType<UserRepository['findById']>, []>(async () => ({
      id: 'user-1',
      ...profile,
      createdAt: NOW,
      providers: ['google'],
    })),
    deleteById: jest.fn(),
  };
  const sessions = {
    create: jest.fn(async () => ({ token: 'token', expiresAt: NOW })),
    cleanupExpired: jest.fn(async () => undefined),
  };
  const service = createAuthService({
    users,
    sessions,
    verifyGoogleIdToken: async () => ({ ...claims, ...verified }),
    now: () => NOW,
  });
  const login = () => service.loginWithGoogle('id-token', 'agent');
  return { users, sessions, login };
}

describe('loginWithGoogle', () => {
  it('creates a user for a new subject and opens a session', async () => {
    const { users, sessions, login } = setup();

    await expect(login()).resolves.toEqual({
      token: 'token',
      expiresAt: NOW,
      user: { id: 'user-1', ...profile, providers: ['google'], createdAt: NOW.toISOString() },
    });
    expect(users.createWithIdentity).toHaveBeenCalledWith(key, profile);
    expect(users.recordLogin).not.toHaveBeenCalled();
    expect(sessions.cleanupExpired).toHaveBeenCalledWith('user-1');
    expect(sessions.create).toHaveBeenCalledWith('user-1', 'agent');
  });

  it('refreshes the profile of an existing user', async () => {
    const { users, login } = setup();
    users.findIdentity.mockResolvedValue(identity);

    await login();

    expect(users.recordLogin).toHaveBeenCalledWith(identity, profile, NOW);
    expect(users.createWithIdentity).not.toHaveBeenCalled();
  });

  it.each([
    ['an unverified email', { emailVerified: false }],
    ['no email', { email: null }],
  ])('rejects %s before touching the database', async (_label, verified) => {
    const { users, sessions, login } = setup(verified);

    await expect(login()).rejects.toMatchObject({ statusCode: 401, code: 'EMAIL_NOT_VERIFIED' });
    expect(users.findIdentity).not.toHaveBeenCalled();
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('continues as an existing user when a concurrent first login created it', async () => {
    const { users, sessions, login } = setup();
    users.findIdentity.mockResolvedValueOnce(undefined).mockResolvedValueOnce(identity);
    users.createWithIdentity.mockRejectedValue(duplicate());

    await expect(login()).resolves.toMatchObject({ user: { id: 'user-1' } });
    expect(users.recordLogin).toHaveBeenCalledWith(identity, profile, NOW);
    expect(sessions.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the duplicate identity cannot be read back', duplicate()],
    ['another constraint fails', new DbError({ code: '23505', constraint: 'other' })],
    ['the transaction fails', new DbError({ code: '40001' })],
  ])('passes the error on when %s', async (_label, error) => {
    const { users, sessions, login } = setup();
    users.createWithIdentity.mockRejectedValue(error);

    await expect(login()).rejects.toBe(error);
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('opens no session when the user was deleted meanwhile', async () => {
    const { users, sessions, login } = setup();
    users.findById.mockResolvedValue(undefined);

    await expect(login()).rejects.toThrow('no longer exists');
    expect(sessions.create).not.toHaveBeenCalled();
  });
});
