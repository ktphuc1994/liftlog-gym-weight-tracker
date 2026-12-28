import { render, screen } from '@testing-library/react-native';

import { HomeScreen } from './HomeScreen';

describe('HomeScreen', () => {
  it('shows its title', async () => {
    await render(<HomeScreen />);

    expect(screen.getByText('Home')).toBeTruthy();
  });
});
