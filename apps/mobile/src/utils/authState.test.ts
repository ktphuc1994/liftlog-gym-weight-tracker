import { authReducer, initialAuthState, type AuthEvent, type AuthState } from './authState';

const user = { id: 'u1', email: 'a@b.c', displayName: null, avatarUrl: null };
const other = { ...user, displayName: 'Ann' };
const signedIn: AuthState = { status: 'signedIn', user };

describe('authReducer', () => {
  it('starts loading', () => {
    expect(initialAuthState).toEqual({ status: 'loading' });
  });

  it.each<[AuthState, AuthEvent, AuthState]>([
    [{ status: 'loading' }, { type: 'signedOut' }, { status: 'signedOut' }],
    [{ status: 'loading' }, { type: 'guest' }, { status: 'guest' }],
    [{ status: 'loading' }, { type: 'signedIn', user }, signedIn],
    [{ status: 'signedOut' }, { type: 'guest' }, { status: 'guest' }],
    [{ status: 'signedOut' }, { type: 'signedIn', user: null }, { status: 'signedIn', user: null }],
    [{ status: 'guest' }, { type: 'signedIn', user }, signedIn],
    [signedIn, { type: 'userRefreshed', user: other }, { status: 'signedIn', user: other }],
    [signedIn, { type: 'signedOut' }, { status: 'signedOut' }],
  ])('moves %j on %j', (state, event, expected) => {
    expect(authReducer(state, event)).toEqual(expected);
  });

  it.each<[AuthState, AuthEvent]>([
    [{ status: 'signedOut' }, { type: 'signedOut' }],
    [{ status: 'guest' }, { type: 'signedOut' }],
    [signedIn, { type: 'guest' }],
    [signedIn, { type: 'signedIn', user: other }],
    [{ status: 'signedOut' }, { type: 'userRefreshed', user }],
  ])('ignores %j on %j', (state, event) => {
    expect(authReducer(state, event)).toBe(state);
  });
});
