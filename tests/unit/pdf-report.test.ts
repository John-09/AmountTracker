import { createReportHtml } from '@/services/pdf-report';
import type { LedgerEntry } from '@/types';
import { getDateRange } from '@/utils/dates';

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));

test('PDF source escapes ledger notes and calculates expense, credit, and net amounts', () => {
  const entry: LedgerEntry = {
    id: 'expense', type: 'expense', amountPaise: 25050, categoryId: 'food', categoryName: 'Food',
    categoryIcon: null, categoryColor: null, paymentMethod: 'upi',
    entryDate: '2026-12-10', note: 'Tea < & >', createdAt: '', updatedAt: '',
  };
  const html = createReportHtml(getDateRange('month', new Date(2026, 11, 10)), [
    entry, { ...entry, id: 'credit', type: 'credit', amountPaise: 50000, categoryName: null, note: null },
  ]);
  expect(html).toContain('December 2026 statement');
  expect(html).toContain('Tea &lt; &amp; &gt;');
  expect(html).toContain('<th>Payment method</th>');
  expect(html).toContain('<td>UPI</td>');
  expect(html).toMatch(/Net change<\/td><td class="number">₹249\.5/);
});
