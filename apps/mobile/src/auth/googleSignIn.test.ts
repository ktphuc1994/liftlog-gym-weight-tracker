import type * as Wrapper from './googleSignIn';

jest.mock('react-native-nitro-google-signin', () => ({
  GoogleOneTapSignIn: {
    configure: jest.fn(),
    checkPlayServices: jest.fn(),
    signIn: jest.fn(),
    createAccount: jest.fn(),
    presentExplicitSignIn: jest.fn(),
    signOut: jest.fn(),
    revokeAccess: jest.fn(),
  },
  isSuccessResponse: (r: { type: string; data: unknown }) => r.type === 'success' && !!r.data,
  isNoSavedCredentialFoundResponse: (r: { type: string }) => r.type === 'noSavedCredentialFound',
  isErrorWithCode: (e: { code?: unknown }) => typeof e?.code === 'string',
  statusCodes: {
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
    DEVELOPER_ERROR: 'DEVELOPER_ERROR',
  },
}));

const success = { type: 'success', data: { idToken: 'id-token' } };
const none = { type: 'noSavedCredentialFound', data: null };
const cancelled = { type: 'cancelled', data: null };

let google: Record<string, jest.Mock>;
let wrapper: typeof Wrapper;

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client-id';
  // A fresh module per test: `configure` happens once per module instance.
  jest.resetModules();
  google = jest.requireMock('react-native-nitro-google-signin').GoogleOneTapSignIn;
  Object.values(google).forEach((mock) => mock.mockReset());
  wrapper = jest.requireActual('./googleSignIn');
});

describe('signIn', () => {
  it('configures once with the Web client ID and returns the ID token', async () => {
    google.signIn!.mockResolvedValue(success);

    await expect(wrapper.signIn()).resolves.toEqual({ type: 'success', idToken: 'id-token' });
    await wrapper.signIn();

    expect(google.configure).toHaveBeenCalledTimes(1);
    expect(google.configure).toHaveBeenCalledWith({ webClientId: 'web-client-id' });
    expect(google.checkPlayServices).toHaveBeenCalledTimes(2);
    expect(google.createAccount).not.toHaveBeenCalled();
  });

  it('falls back to createAccount', async () => {
    google.signIn!.mockResolvedValue(none);
    google.createAccount!.mockResolvedValue(success);

    await expect(wrapper.signIn()).resolves.toMatchObject({ type: 'success' });
    expect(google.presentExplicitSignIn).not.toHaveBeenCalled();
  });

  it('falls back to the explicit dialog', async () => {
    google.signIn!.mockResolvedValue(none);
    google.createAccount!.mockResolvedValue(none);
    google.presentExplicitSignIn!.mockResolvedValue(success);

    await expect(wrapper.signIn()).resolves.toMatchObject({ type: 'success' });
  });

  it.each([
    ['signIn', []],
    ['createAccount', ['signIn']],
    ['presentExplicitSignIn', ['signIn', 'createAccount']],
  ])('stops when the user cancels at %s', async (step, before) => {
    before.forEach((name) => google[name]!.mockResolvedValue(none));
    google[step]!.mockResolvedValue(cancelled);

    await expect(wrapper.signIn()).resolves.toEqual({ type: 'cancelled' });
    if (step === 'signIn') expect(google.createAccount).not.toHaveBeenCalled();
  });

  it.each([
    ['PLAY_SERVICES_NOT_AVAILABLE', 'playServices'],
    ['DEVELOPER_ERROR', 'notSetUp'],
    ['SOMETHING_NEW', 'failed'],
    [undefined, 'failed'],
  ] as const)('maps the error code %s', async (code, message) => {
    google.checkPlayServices!.mockRejectedValue(Object.assign(new Error('native'), { code }));

    await expect(wrapper.signIn()).rejects.toMatchObject({
      name: 'GoogleSignInFailure',
      message: wrapper.GOOGLE_SIGN_IN_MESSAGES[message],
    });
    expect(google.signIn).not.toHaveBeenCalled();
  });

  it.each([
    ['no credential at any step', none],
    ['a success without ID token', { type: 'success', data: { idToken: '' } }],
  ])('fails on %s', async (_label, response) => {
    google.signIn!.mockResolvedValue(response);
    google.createAccount!.mockResolvedValue(response);
    google.presentExplicitSignIn!.mockResolvedValue(response);

    await expect(wrapper.signIn()).rejects.toMatchObject({
      message: wrapper.GOOGLE_SIGN_IN_MESSAGES.failed,
    });
  });
});

describe('signOut and revokeAccess', () => {
  it('forwards to the library', async () => {
    await wrapper.signOut();
    await wrapper.revokeAccess('a@b.c');

    expect(google.signOut).toHaveBeenCalledTimes(1);
    expect(google.revokeAccess).toHaveBeenCalledWith('a@b.c');
  });

  it('ignores their failures', async () => {
    google.signOut!.mockRejectedValue(new Error('SIGN_OUT_FAILED'));
    google.revokeAccess!.mockRejectedValue(new Error('REVOKE_ACCESS_FAILED'));

    await expect(wrapper.signOut()).resolves.toBeUndefined();
    await expect(wrapper.revokeAccess('a@b.c')).resolves.toBeUndefined();
  });
});
