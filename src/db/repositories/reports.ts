import type { SQLiteDatabase } from 'expo-sqlite';
import type { DateRange, PaymentMethod } from '@/types';

import { listCategoryBudgets } from './category-budgets';
import { listCategories } from './categories';
import { getDashboardSummary } from './dashboard';

export interface PaymentTotal {
  method: PaymentMethod | null;
  spentPaise: number;
  receivedPaise: number;
}

async function readSpendingReport(
  db: SQLiteDatabase, range: DateRange, previous: { startDate: string; endDate: string },
) {
  const summary = await getDashboardSummary(db, range);
  const comparison = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(amount_paise), 0) AS total FROM ledger_entries
     WHERE type = 'expense' AND entry_date BETWEEN ? AND ?`, previous.startDate, previous.endDate,
  );
  const payments = await db.getAllAsync<PaymentTotal>(
    `SELECT payment_method AS method,
       SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END) AS spentPaise,
       SUM(CASE WHEN type = 'credit' THEN amount_paise ELSE 0 END) AS receivedPaise
     FROM ledger_entries WHERE entry_date BETWEEN ? AND ?
     GROUP BY payment_method ORDER BY spentPaise DESC, receivedPaise DESC, method`, range.startDate, range.endDate,
  );
  return {
    summary,
    previousExpensesPaise: comparison?.total ?? 0,
    payments,
    budgets: await listCategoryBudgets(db),
    categories: await listCategories(db, true),
  };
}

export async function getSpendingReport(
  db: SQLiteDatabase, range: DateRange, previous: { startDate: string; endDate: string },
) {
  let report: Awaited<ReturnType<typeof readSpendingReport>> | undefined;
  await db.withExclusiveTransactionAsync(async (transaction) => {
    report = await readSpendingReport(transaction, range, previous);
  });
  return report!;
}
