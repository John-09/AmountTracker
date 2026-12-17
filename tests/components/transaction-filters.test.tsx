import { fireEvent, render, screen } from '@testing-library/react-native';

import { TransactionFilterSheet } from '@/components/transactions/filter-sheet';
import { TransactionTotalsBar } from '@/components/transactions/totals-bar';
import type { ExpenseCategory } from '@/types';
import { getDateRange } from '@/utils/dates';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('@/components/ui/date-field', () => ({
  DateField: ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => {
    const { TextInput } = require('react-native');
    return <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} />;
  },
}));

const category: ExpenseCategory = {
  id: 'food', name: 'Food', icon: 'restaurant-outline', color: '#14804A',
  sortOrder: 0, isDefault: true, isArchived: false,
  createdAt: '2026-12-01', updatedAt: '2026-12-01',
};

test('filter changes are drafts until Apply, and Close does not apply them', async () => {
  const onApply = jest.fn();
  const onClose = jest.fn();
  await render(<TransactionFilterSheet value={{ range: getDateRange('month'), type: 'all', categoryId: null }}
    categories={[category]} onApply={onApply} onClose={onClose} />);
  await fireEvent.press(screen.getByLabelText('Category filter: Food'));
  expect(onApply).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('Close filters'));
  expect(onClose).toHaveBeenCalled();
  expect(onApply).not.toHaveBeenCalled();
});

test('choosing a category limits to expenses and switching to credits clears it', async () => {
  const onApply = jest.fn();
  await render(<TransactionFilterSheet value={{ range: null, type: 'all', categoryId: null }}
    categories={[category]} onApply={onApply} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByLabelText('Category filter: Food'));
  await fireEvent.press(screen.getByText('Apply filters'));
  expect(onApply).toHaveBeenLastCalledWith({ range: null, type: 'expense', categoryId: 'food' });
  await fireEvent.press(screen.getByLabelText('Type filter: Credits'));
  await fireEvent.press(screen.getByText('Apply filters'));
  expect(onApply).toHaveBeenLastCalledWith({ range: null, type: 'credit', categoryId: null });
});

test('invalid custom date ranges stay open, and valid ranges apply together', async () => {
  const onApply = jest.fn();
  await render(<TransactionFilterSheet value={{ range: null, type: 'all', categoryId: null }}
    categories={[category]} onApply={onApply} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByLabelText('Date filter: Custom dates'));
  await fireEvent.changeText(screen.getByLabelText('From date'), '2026-12-17');
  await fireEvent.changeText(screen.getByLabelText('To date'), '2026-12-01');
  await fireEvent.press(screen.getByText('Apply filters'));
  expect(onApply).not.toHaveBeenCalled();
  expect(screen.getByText('Choose a valid start and end date.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('To date'), '2026-12-20');
  await fireEvent.press(screen.getByText('Apply filters'));
  expect(onApply).toHaveBeenCalledWith({
    range: { preset: 'custom', startDate: '2026-12-17', endDate: '2026-12-20', label: 'Custom range' },
    type: 'all', categoryId: null,
  });
});

test('Reset clears date, category, and type only after Apply', async () => {
  const onApply = jest.fn();
  await render(<TransactionFilterSheet value={{ range: getDateRange('month'), type: 'expense', categoryId: 'food' }}
    categories={[category]} onApply={onApply} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByText('Reset'));
  expect(onApply).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Apply filters'));
  expect(onApply).toHaveBeenCalledWith({ range: null, type: 'all', categoryId: null });
});

test('the total bar labels expense and credit totals separately', async () => {
  await render(<TransactionTotalsBar type="all" loading={false} error={false}
    totals={{ count: 65, expensesPaise: 59650, creditsPaise: 200000, netPaise: 140350 }} />);
  expect(screen.getByLabelText('Filtered expenses total: ₹596.5')).toBeTruthy();
  expect(screen.getByText('Across all 65 matching entries')).toBeTruthy();
  expect(screen.getByText('Credits ₹2,000')).toBeTruthy();
  expect(screen.getByText('Net +₹1,403.5')).toBeTruthy();
});

test('stale totals are hidden while updating filters', async () => {
  await render(<TransactionTotalsBar type="expense" loading error={false}
    totals={{ count: 2, expensesPaise: 50000, creditsPaise: 0, netPaise: -50000 }} />);
  expect(screen.getByText('Updating filtered totals…')).toBeTruthy();
  expect(screen.queryByText('₹500')).toBeNull();
});
