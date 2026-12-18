import { randomUUID } from 'expo-crypto';
import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import type {
  BalanceSummary,
  EntryDraft,
  EntryFilters,
  EntryGrouping,
  EntryGroupTotal,
  EntryReport,
  EntryTotals,
  LedgerEntry,
  LedgerEntryRow,
} from '@/types';
import { isValidLocalDate } from '@/utils/dates';

import { mapEntry } from './mappers';

const ENTRY_SELECT = `
  SELECT
    entry.id,
    entry.type,
    entry.amount_paise,
    entry.category_id,
    category.name AS category_name,
    category.icon AS category_icon,
    category.color AS category_color,
    entry.payment_method,
    entry.entry_date,
    entry.note,
    entry.created_at,
    entry.updated_at
  FROM ledger_entries entry
  LEFT JOIN categories category ON category.id = entry.category_id
`;

export function validateEntryDraft(draft: EntryDraft): void {
  if (!Number.isSafeInteger(draft.amountPaise) || draft.amountPaise <= 0) {
    throw new Error('Enter an amount greater than zero.');
  }
  if (!isValidLocalDate(draft.entryDate)) {
    throw new Error('Choose a valid date.');
  }
  if (draft.type === 'expense' && !draft.categoryId) {
    throw new Error('Choose an expense category.');
  }
  if (draft.type === 'credit' && draft.categoryId) {
    throw new Error('Credits do not use an expense category.');
  }
}

export async function createEntry(db: SQLiteDatabase, draft: EntryDraft): Promise<LedgerEntry> {
  validateEntryDraft(draft);
  const id = randomUUID();
  const timestamp = new Date().toISOString();
  const note = draft.note?.trim() || null;

  await db.runAsync(
    `INSERT INTO ledger_entries
      (id, type, amount_paise, category_id, entry_date, note, created_at, updated_at, payment_method)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    draft.type,
    draft.amountPaise,
    draft.categoryId,
    draft.entryDate,
    note,
    timestamp,
    timestamp,
    draft.paymentMethod ?? null,
  );

  const entry = await getEntryById(db, id);
  if (!entry) throw new Error('Unable to create entry.');
  return entry;
}

export async function updateEntry(
  db: SQLiteDatabase,
  id: string,
  draft: EntryDraft,
): Promise<LedgerEntry> {
  validateEntryDraft(draft);
  const result = await db.runAsync(
    `UPDATE ledger_entries
     SET type = ?, amount_paise = ?, category_id = ?, entry_date = ?, note = ?, updated_at = ?, payment_method = ?
     WHERE id = ?`,
    draft.type,
    draft.amountPaise,
    draft.categoryId,
    draft.entryDate,
    draft.note?.trim() || null,
    new Date().toISOString(),
    draft.paymentMethod ?? null,
    id,
  );

  if (result.changes === 0) throw new Error('This entry no longer exists.');
  const entry = await getEntryById(db, id);
  if (!entry) throw new Error('Unable to update entry.');
  return entry;
}

export async function deleteEntry(db: SQLiteDatabase, id: string): Promise<LedgerEntry | null> {
  const entry = await getEntryById(db, id);
  if (!entry) return null;
  const result = await db.runAsync('DELETE FROM ledger_entries WHERE id = ?', id);
  return result.changes ? entry : null;
}

export async function restoreDeletedEntry(db: SQLiteDatabase, entry: LedgerEntry): Promise<void> {
  await db.runAsync(
    `INSERT INTO ledger_entries
       (id, type, amount_paise, category_id, entry_date, note, created_at, updated_at, payment_method)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    entry.id, entry.type, entry.amountPaise, entry.categoryId, entry.entryDate,
    entry.note, entry.createdAt, entry.updatedAt, entry.paymentMethod ?? null,
  );
}

export async function getEntryById(db: SQLiteDatabase, id: string): Promise<LedgerEntry | null> {
  const row = await db.getFirstAsync<LedgerEntryRow>(`${ENTRY_SELECT} WHERE entry.id = ?`, id);
  return row ? mapEntry(row) : null;
}

function buildEntryWhere(filters: EntryFilters): { where: string; params: SQLiteBindValue[] } {
  const conditions: string[] = [];
  const params: SQLiteBindValue[] = [];

  if (filters.dateRange) {
    conditions.push('entry.entry_date BETWEEN ? AND ?');
    params.push(filters.dateRange.startDate, filters.dateRange.endDate);
  }
  if (filters.type && filters.type !== 'all') {
    conditions.push('entry.type = ?');
    params.push(filters.type);
  }
  if (filters.categoryId) {
    conditions.push('entry.category_id = ?');
    params.push(filters.categoryId);
  }
  if (filters.paymentMethod === 'unspecified') {
    conditions.push('entry.payment_method IS NULL');
  } else if (filters.paymentMethod) {
    conditions.push('entry.payment_method = ?');
    params.push(filters.paymentMethod);
  }
  if (filters.search?.trim()) {
    conditions.push("LOWER(COALESCE(entry.note, '')) LIKE ?");
    params.push(`%${filters.search.trim().toLowerCase()}%`);
  }

  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
}

export async function listEntries(
  db: SQLiteDatabase,
  filters: EntryFilters = {},
  grouping: EntryGrouping = 'date',
): Promise<LedgerEntry[]> {
  const { where, params } = buildEntryWhere(filters);
  const limit = filters.limit ? 'LIMIT ? OFFSET ?' : '';
  if (filters.limit) params.push(filters.limit, filters.offset ?? 0);

  const order = grouping === 'category'
    ? "entry.type = 'credit', category.name COLLATE NOCASE, category.id, entry.entry_date DESC, entry.created_at DESC, entry.id"
    : 'entry.entry_date DESC, entry.created_at DESC, entry.id';

  const rows = await db.getAllAsync<LedgerEntryRow>(
    `${ENTRY_SELECT}
     ${where}
     ORDER BY ${order}
     ${limit}`,
    params,
  );
  return rows.map(mapEntry);
}

interface TotalsRow {
  count: number;
  expenses: number;
  credits: number;
}

const TOTALS_SQL = `COUNT(*) AS count,
  COALESCE(SUM(CASE WHEN entry.type = 'expense' THEN entry.amount_paise ELSE 0 END), 0) AS expenses,
  COALESCE(SUM(CASE WHEN entry.type = 'credit' THEN entry.amount_paise ELSE 0 END), 0) AS credits`;

function mapTotals(row: TotalsRow): EntryTotals {
  return {
    count: row.count,
    expensesPaise: row.expenses,
    creditsPaise: row.credits,
    netPaise: row.credits - row.expenses,
  };
}

export async function getEntryReport(
  db: SQLiteDatabase,
  filters: EntryFilters,
  grouping: EntryGrouping,
): Promise<EntryReport> {
  const { where, params } = buildEntryWhere(filters);
  let report: EntryReport | undefined;

  // Read the page and its full-match totals from the same snapshot. Pagination
  // affects the entries only, never the grand total or a group's subtotal.
  await db.withExclusiveTransactionAsync(async (transaction) => {
    const entries = await listEntries(transaction, filters, grouping);
    const totals = await transaction.getFirstAsync<TotalsRow>(
      `SELECT ${TOTALS_SQL} FROM ledger_entries entry ${where}`, params,
    );
    const key = grouping === 'date'
      ? 'entry.entry_date'
      : "CASE WHEN entry.type = 'credit' THEN 'credits' ELSE 'category:' || entry.category_id END";
    const title = grouping === 'date'
      ? 'entry.entry_date'
      : "CASE WHEN entry.type = 'credit' THEN 'Credits' ELSE category.name END";
    const rows = await transaction.getAllAsync<TotalsRow & {
      group_key: string; title: string; color: string | null;
    }>(
      `SELECT ${key} AS group_key, ${title} AS title,
         ${grouping === 'date' ? 'NULL' : 'category.color'} AS color, ${TOTALS_SQL}
       FROM ledger_entries entry
       LEFT JOIN categories category ON category.id = entry.category_id
       ${where}
       GROUP BY ${key}
       ORDER BY ${grouping === 'date' ? 'group_key DESC' : "group_key = 'credits', title COLLATE NOCASE, group_key"}`,
      params,
    );
    const groups: EntryGroupTotal[] = rows.map((row) => ({
      ...mapTotals(row), key: row.group_key, title: row.title, color: row.color,
    }));
    report = { entries, totals: mapTotals(totals!), groups };
  });
  return report!;
}

export async function getBalanceSummary(db: SQLiteDatabase): Promise<BalanceSummary> {
  const row = await db.getFirstAsync<{ credits: number; expenses: number }>(`
    SELECT
      COALESCE(SUM(CASE WHEN type = 'credit' THEN amount_paise ELSE 0 END), 0) AS credits,
      COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) AS expenses
    FROM ledger_entries
  `);

  const totalCreditsPaise = row?.credits ?? 0;
  const totalExpensesPaise = row?.expenses ?? 0;
  return {
    totalCreditsPaise,
    totalExpensesPaise,
    balancePaise: totalCreditsPaise - totalExpensesPaise,
  };
}

export async function getExpenseSummaryForDate(
  db: SQLiteDatabase,
  date: string,
): Promise<{ totalPaise: number; count: number }> {
  const row = await db.getFirstAsync<{ total: number; count: number }>(
    `SELECT COALESCE(SUM(amount_paise), 0) AS total, COUNT(*) AS count
     FROM ledger_entries WHERE type = 'expense' AND entry_date = ?`,
    date,
  );
  return { totalPaise: row?.total ?? 0, count: row?.count ?? 0 };
}

export async function hasExpenseOnDate(db: SQLiteDatabase, date: string): Promise<boolean> {
  const row = await db.getFirstAsync<{ exists_flag: number }>(
    `SELECT EXISTS(
      SELECT 1 FROM ledger_entries WHERE type = 'expense' AND entry_date = ?
    ) AS exists_flag`,
    date,
  );
  return row?.exists_flag === 1;
}
