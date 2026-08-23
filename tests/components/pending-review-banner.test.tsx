import { fireEvent, render, screen } from '@testing-library/react-native';

import { PendingReviewBanner } from '@/components/dashboard/pending-review-banner';

describe('PendingReviewBanner', () => {
  test('shows the pending count and opens review', async () => {
    const onPress = jest.fn();
    await render(<PendingReviewBanner count={3} onPress={onPress} />);

    fireEvent.press(screen.getByRole('button', { name: '3 detected transactions need review' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('stays hidden when there is nothing to review', async () => {
    await render(<PendingReviewBanner count={0} onPress={jest.fn()} />);
    expect(screen.queryByText(/need review/)).toBeNull();
  });
});
