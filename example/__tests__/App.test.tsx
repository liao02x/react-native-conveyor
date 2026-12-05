import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import App from '../App';

describe('Example App smoke test', () => {
  it('renders playground controls and switches to empty dataset cleanly', async () => {
    await render(<App />);

    expect(screen.getByText('react-native-conveyor')).toBeTruthy();
    await fireEvent.press(screen.getAllByText('0')[0]);
    expect(
      screen.getByText('Empty dataset (0 items) — select 1, 3, or 20 below'),
    ).toBeTruthy();
  });
});
