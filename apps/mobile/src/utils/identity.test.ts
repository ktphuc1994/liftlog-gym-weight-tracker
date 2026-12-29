import { getIdentityLine } from './identity';

const user = { id: 'u1', email: 'a@b.c', displayName: 'Ann', avatarUrl: null };

describe('getIdentityLine', () => {
  it('says Guest for a guest', () => {
    expect(getIdentityLine({ status: 'guest' })).toBe('Guest');
  });

  it('prefers the display name', () => {
    expect(getIdentityLine({ status: 'signedIn', user })).toBe('Ann');
  });

  it.each([null, ''])('falls back to the email for the display name %p', (displayName) => {
    expect(getIdentityLine({ status: 'signedIn', user: { ...user, displayName } })).toBe('a@b.c');
  });

  it('says Signed in without a cached user', () => {
    expect(getIdentityLine({ status: 'signedIn', user: null })).toBe('Signed in');
  });
});
