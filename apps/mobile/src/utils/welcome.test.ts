import { DEFAULT_APP_NAME, getWelcomeMessage } from './welcome';

describe('getWelcomeMessage', () => {
  it('returns the given name', () => {
    expect(getWelcomeMessage('Gym Log')).toBe('Gym Log');
  });

  it('trims surrounding whitespace', () => {
    expect(getWelcomeMessage('  Gym Log \n')).toBe('Gym Log');
  });

  it('falls back to the default name for an empty string', () => {
    expect(getWelcomeMessage('')).toBe(DEFAULT_APP_NAME);
  });

  it('falls back to the default name for a whitespace-only string', () => {
    expect(getWelcomeMessage('   \t ')).toBe('Lift Log');
  });
});
