import type { SessionRecord, SessionRepository } from '../db/repositories/sessions.js';
import { hashToken, TOKEN_PATTERN } from '../lib/token.js';
import { createSessionService } from './session.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date('2026-12-23T10:00:00.000Z');
const at = (offset: number) => new Date(NOW.getTime() + offset);
const token = 'a'.repeat(43);

const stored = (overrides: Partial<SessionRecord> = {}): SessionRecord => ({
  id: 'session-1',
  userId: 'user-1',
  createdAt: at(-DAY),
  lastUsedAt: at(-2 * HOUR),
  expiresAt: at(10 * DAY),
  absoluteExpiresAt: at(200 * DAY),
  ...overrides,
});

function setup(found?: SessionRecord, lifetime = { idleDays: 90, maxDays: 365 }) {
  const sessions: jest.Mocked<SessionRepository> = {
    insert: jest.fn().mockResolvedValue(undefined),
    findByTokenHash: jest.fn().mockResolvedValue(found),
    touch: jest.fn().mockResolvedValue(undefined),
    deleteById: jest.fn().mockResolvedValue(undefined),
    deleteAllForUser: jest.fn().mockResolvedValue(undefined),
    deleteExpiredForUser: jest.fn().mockResolvedValue(undefined),
  };
  const service = createSessionService({ sessions, ...lifetime, now: () => NOW });
  return { service, sessions };
}

describe('create', () => {
  it('stores only the token hash, with all timestamps from the clock', async () => {
    const { service, sessions } = setup();

    const result = await service.create('user-1', 'phone');

    expect(result.token).toMatch(TOKEN_PATTERN);
    expect(result.expiresAt).toEqual(at(90 * DAY));
    expect(sessions.insert).toHaveBeenCalledWith({
      userId: 'user-1',
      tokenHash: hashToken(result.token),
      userAgent: 'phone',
      createdAt: NOW,
      lastUsedAt: NOW,
      expiresAt: at(90 * DAY),
      absoluteExpiresAt: at(365 * DAY),
    });
  });

  it('caps the first expiry at the absolute limit', async () => {
    const { service } = setup(undefined, { idleDays: 30, maxDays: 30 });

    await expect(service.create('user-1')).resolves.toMatchObject({ expiresAt: at(30 * DAY) });
  });

  it.each([
    ['missing', undefined, null],
    ['too long', 'x'.repeat(600), 'x'.repeat(512)],
  ])('stores a %s user agent safely', async (_label, userAgent, expected) => {
    const { service, sessions } = setup();

    await service.create('user-1', userAgent);

    expect(sessions.insert.mock.calls[0]![0].userAgent).toBe(expected);
  });
});

describe('authenticate', () => {
  it.each(['', 'short', 'a'.repeat(44), `${'a'.repeat(42)}+`])(
    'rejects the malformed token "%s" without a query',
    async (malformed) => {
      const { service, sessions } = setup(stored());

      await expect(service.authenticate(malformed)).rejects.toMatchObject({
        statusCode: 401,
        code: 'UNAUTHENTICATED',
      });
      expect(sessions.findByTokenHash).not.toHaveBeenCalled();
    },
  );

  it('rejects an unknown token after looking up its hash', async () => {
    const { service, sessions } = setup();

    await expect(service.authenticate(token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(sessions.findByTokenHash).toHaveBeenCalledWith(hashToken(token));
  });

  it.each([
    ['its expiry is reached', { expiresAt: NOW }],
    ['its expiry has passed', { expiresAt: at(-1) }],
    ['the absolute limit is reached', { absoluteExpiresAt: NOW }],
  ])('deletes the session and rejects when %s', async (_label, overrides) => {
    const { service, sessions } = setup(stored(overrides));

    await expect(service.authenticate(token)).rejects.toMatchObject({
      statusCode: 401,
      code: 'SESSION_EXPIRED',
    });
    expect(sessions.deleteById).toHaveBeenCalledWith('session-1');
    expect(sessions.touch).not.toHaveBeenCalled();
  });

  it.each([30 * 60 * 1000, HOUR])('does not write a session used %i ms ago', async (age) => {
    const session = stored({ lastUsedAt: at(-age) });
    const { service, sessions } = setup(session);

    await expect(service.authenticate(token)).resolves.toBe(session);
    expect(sessions.touch).not.toHaveBeenCalled();
  });

  it('slides a session last written more than an hour ago', async () => {
    const { service, sessions } = setup(stored({ lastUsedAt: at(-HOUR - 1) }));

    const session = await service.authenticate(token);

    const slid = { lastUsedAt: NOW, expiresAt: at(90 * DAY) };
    expect(sessions.touch).toHaveBeenCalledWith('session-1', slid);
    expect(session).toMatchObject(slid);
  });

  it('never slides past the stored absolute limit, whatever the current setting', async () => {
    const { service, sessions } = setup(stored({ absoluteExpiresAt: at(20 * DAY) }));

    await service.authenticate(token);

    expect(sessions.touch).toHaveBeenCalledWith('session-1', {
      lastUsedAt: NOW,
      expiresAt: at(20 * DAY),
    });
  });

  it('passes a database failure on', async () => {
    const { service, sessions } = setup();
    sessions.findByTokenHash.mockRejectedValue(new Error('down'));

    await expect(service.authenticate(token)).rejects.toThrow('down');
  });
});

describe('revocation and cleanup', () => {
  it('delegates to the repository, using the clock for cleanup', async () => {
    const { service, sessions } = setup();

    await service.revoke('session-1');
    await service.revokeAll('user-1');
    await service.cleanupExpired('user-1');

    expect(sessions.deleteById).toHaveBeenCalledWith('session-1');
    expect(sessions.deleteAllForUser).toHaveBeenCalledWith('user-1');
    expect(sessions.deleteExpiredForUser).toHaveBeenCalledWith('user-1', NOW);
  });
});
