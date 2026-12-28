import { render, screen } from '@testing-library/react-native';

import { LoginScreen } from './LoginScreen';

describe('LoginScreen', () => {
  it('shows its title', async () => {
    await render(<LoginScreen />);

    expect(screen.getByText('Sign in')).toBeTruthy();
  });
});
