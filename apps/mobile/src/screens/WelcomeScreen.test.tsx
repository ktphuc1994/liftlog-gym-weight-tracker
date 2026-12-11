import { render, screen } from '@testing-library/react-native';

import { WelcomeScreen } from './WelcomeScreen';

describe('WelcomeScreen', () => {
  it('shows the app title and subtitle', async () => {
    await render(<WelcomeScreen />);

    expect(screen.getByText('Lift Log')).toBeTruthy();
    expect(screen.getByText('Track the weight you lift on every gym machine.')).toBeTruthy();
  });
});
