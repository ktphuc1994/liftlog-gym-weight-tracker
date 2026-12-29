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
  // The library's other sign-in calls list a restricted set of accounts, so they must stay unused.
  afterEach(() => {
    expect(google.signIn).not.toHaveBeenCalled();
    expect(google.createAccount).not.toHaveBeenCalled();
  });

  it('configures once with the Web client ID and returns the ID token', async () => {
    google.presentExplicitSignIn!.mockResolvedValue(success);

    await expect(wrapper.signIn()).resolves.toEqual({ type: 'success', idToken: 'id-token' });
    await wrapper.signIn();

    expect(google.configure).toHaveBeenCalledTimes(1);
    expect(google.configure).toHaveBeenCalledWith({ webClientId: 'web-client-id' });
    expect(google.checkPlayServices).toHaveBeenCalledTimes(2);
    expect(google.presentExplicitSignIn).toHaveBeenCalledTimes(2);
  });

  it('returns cancelled when the user closes the dialog', async () => {
    google.presentExplicitSignIn!.mockResolvedValue(cancelled);

    await expect(wrapper.signIn()).resolves.toEqual({ type: 'cancelled' });
  });

  it.each([
    ['no saved credential', none],
    ['a success without ID token', { type: 'success', data: { idToken: '' } }],
  ])('fails on %s', async (_label, response) => {
    google.presentExplicitSignIn!.mockResolvedValue(response);

    await expect(wrapper.signIn()).rejects.toMatchObject({
      name: 'GoogleSignInFailure',
      message: wrapper.GOOGLE_SIGN_IN_MESSAGES.failed,
    });
  });

  it('does not open the dialog without Play services', async () => {
    google.checkPlayServices!.mockRejectedValue(
      Object.assign(new Error('native'), { code: 'PLAY_SERVICES_NOT_AVAILABLE' }),
    );

    await expect(wrapper.signIn()).rejects.toMatchObject({
      message: wrapper.GOOGLE_SIGN_IN_MESSAGES.playServices,
    });
    expect(google.presentExplicitSignIn).not.toHaveBeenCalled();
  });

  it.each([
    ['DEVELOPER_ERROR', 'notSetUp'],
    ['SOMETHING_NEW', 'failed'],
    [undefined, 'failed'],
  ] as const)('maps the error code %s', async (code, message) => {
    google.presentExplicitSignIn!.mockRejectedValue(Object.assign(new Error('native'), { code }));

    await expect(wrapper.signIn()).rejects.toMatchObject({
      name: 'GoogleSignInFailure',
      message: wrapper.GOOGLE_SIGN_IN_MESSAGES[message],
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
