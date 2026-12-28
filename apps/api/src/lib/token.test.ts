import { generateToken, hashToken, TOKEN_PATTERN } from './token.js';

describe('generateToken', () => {
  it('returns distinct 43-character base64url tokens', () => {
    const tokens = Array.from({ length: 50 }, generateToken);

    tokens.forEach((token) => expect(token).toMatch(TOKEN_PATTERN));
    expect(new Set(tokens).size).toBe(tokens.length);
  });
});

describe('hashToken', () => {
  it('returns the 32-byte SHA-256 digest', () => {
    expect(hashToken('abc').toString('hex')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
