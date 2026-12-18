import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { SQLiteDatabase } from 'expo-sqlite';

import { listEntries } from '@/db/repositories/entries';
import { PAYMENT_LABELS, type DateRange, type LedgerEntry } from '@/types';
import { formatCurrency } from '@/utils/currency';

function escapeHtml(value: string): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

export function createReportHtml(range: DateRange, entries: LedgerEntry[]): string {
  let spent = 0;
  let received = 0;
  const totals = new Map<string, number>();
  const rows = entries.map((entry) => {
    const expense = entry.type === 'expense';
    if (expense) {
      spent += entry.amountPaise;
      const title = entry.categoryName ?? 'Other';
      totals.set(title, (totals.get(title) ?? 0) + entry.amountPaise);
    } else received += entry.amountPaise;
    const description = [entry.categoryName, entry.note].filter(Boolean).join(' · ') || (expense ? 'Expense' : 'Credit');
    const payment = entry.paymentMethod ? PAYMENT_LABELS[entry.paymentMethod] : '';
    return `<tr><td>${escapeHtml(entry.entryDate)}</td><td>${escapeHtml(description)}</td><td>${escapeHtml(payment)}</td>
      <td class="number">${expense ? '−' : '+'}${escapeHtml(formatCurrency(entry.amountPaise))}</td></tr>`;
  });
  const categories = [...totals].sort((a, b) => b[1] - a[1]).map(([name, amount]) =>
    `<tr><td>${escapeHtml(name)}</td><td class="number">${escapeHtml(formatCurrency(amount))}</td></tr>`,
  );

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><style>
  @page { margin: 14mm; }
  body { color: #20302b; font: 12px Arial, sans-serif; margin: 0; }
  h1 { font-size: 24px; margin: 8px 0; }
  h2 { font-size: 16px; margin: 22px 0 8px; break-after: avoid; }
  .brand { color: #217a64; font-weight: bold; }
  .muted { color: #52665e; }
  .summary { background: #e9f3ef; padding: 14px; margin-top: 18px; break-inside: avoid; }
  .number { text-align: right; white-space: nowrap; }
  .summary td { font-weight: bold; }
  table { width: 100%; border-collapse: collapse; table-layout: auto; }
  th, td { text-align: left; padding: 8px; border-bottom: 1px solid #dce5e0; overflow-wrap: anywhere; }
  th { background: #f3f6f4; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
</style></head><body>
  <div class="brand">AmountTracker</div>
  <h1>${escapeHtml(range.label)} statement</h1>
  <div class="muted">${escapeHtml(range.startDate)} through ${escapeHtml(range.endDate)}</div>
  <div class="summary"><table><tbody>
    <tr><td>Expenses</td><td class="number">${escapeHtml(formatCurrency(spent))}</td></tr>
    <tr><td>Credits</td><td class="number">${escapeHtml(formatCurrency(received))}</td></tr>
    <tr><td>Net change</td><td class="number">${escapeHtml(formatCurrency(received - spent))}</td></tr>
  </tbody></table></div>
  ${categories.length ? `<h2>Expenses by category</h2><table><tbody>${categories.join('')}</tbody></table>` : ''}
  <h2>Transactions</h2>
  ${rows.length ? `<table><thead><tr><th>Date</th><th>Description</th><th>Payment method</th><th class="number">Amount</th></tr></thead>
  <tbody>${rows.join('')}</tbody></table>` : '<p>No transactions in this period.</p>'}
</body></html>`;
}

export async function exportReportPdf(db: SQLiteDatabase, range: DateRange): Promise<void> {
  if (!await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
  const entries = await listEntries(db, { dateRange: range });
  const { uri } = await Print.printToFileAsync({ html: createReportHtml(range, entries), width: 595, height: 842 });
  const file = new File(uri);
  const destination = new File(Paths.cache, `AmountTracker-${range.startDate}-${range.endDate}-${Date.now()}.pdf`);
  file.move(destination);
  await Sharing.shareAsync(destination.uri, {
    mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Share AmountTracker PDF report',
  });
}
