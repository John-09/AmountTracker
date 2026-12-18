import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from '@/db/migrations';
import { saveCategoryBudget } from '@/db/repositories/category-budgets';
import { deleteEntry, getEntryReport, listEntries, restoreDeletedEntry, updateEntry } from '@/db/repositories/entries';
import { getSpendingReport } from '@/db/repositories/reports';
import { getMonthlyBudget, setMonthlyBudget } from '@/db/repositories/settings';
import { listExpenseTemplates, saveExpenseTemplate } from '@/db/repositories/templates';
import { INITIAL_SCHEMA_SQL, MONEY_SCHEMA_SQL, PLANNING_SCHEMA_SQL, REPORTING_SCHEMA_SQL } from '@/db/schema';
import type { EntryFilters } from '@/types';
import { getDateRange } from '@/utils/dates';
import { getReportPeriod } from '@/utils/report-period';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

type BindValue = string | number | null;
function bind(args: (BindValue | BindValue[])[]): BindValue[] {
  return args.flat();
}

interface TestSQLite {
  exec: (sql: string) => void;
  close: () => void;
  prepare: (sql: string) => {
    all: (...params: (string | number | null)[]) => unknown[];
    get: (...params: (string | number | null)[]) => unknown;
    run: (...params: BindValue[]) => { changes: number };
  };
}
// Node 24's real SQLite engine verifies the SQL without mocking its results.
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => TestSQLite };

const month: EntryFilters = { dateRange: { startDate: '2026-12-01', endDate: '2026-12-31' } };
let sqlite: TestSQLite;
let db: SQLiteDatabase;

function initializeLedger(version: 1 | 2 | 3 | 4) {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(INITIAL_SCHEMA_SQL);
  if (version >= 2) sqlite.exec(PLANNING_SCHEMA_SQL);
  if (version >= 3) sqlite.exec(REPORTING_SCHEMA_SQL);
  if (version === 4) sqlite.exec(MONEY_SCHEMA_SQL);
  sqlite.exec(`PRAGMA user_version = ${version};`);
  for (const [id, name, archived] of [['food', 'Food', 0], ['grocery', 'Groceries', 0], ['travel', 'Travel', 1]]) {
    sqlite.prepare(`INSERT INTO categories
      (id, name, icon, color, is_archived, created_at, updated_at)
      VALUES (?, ?, 'wallet-outline', '#14804A', ?, '2026-12-01', '2026-12-01')`).run(id, name, archived);
  }
  const insert = sqlite.prepare(`INSERT INTO ledger_entries
    (id, type, amount_paise, category_id, entry_date, note, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, '2026-12-17T10:00:00Z', '2026-12-17T10:00:00Z')`);
  insert.run('lunch', 'expense', 10100, 'food', '2026-12-17', 'Lunch');
  insert.run('dinner', 'expense', 25000, 'food', '2026-12-16', 'Dinner');
  insert.run('rice', 'expense', 12550, 'grocery', '2026-12-17', 'Rice');
  insert.run('travel', 'expense', 6000, 'travel', '2026-12-17', 'Train');
  insert.run('credit', 'credit', 200000, null, '2026-12-17', 'Opening balance');
  insert.run('old', 'expense', 90000, 'food', '2026-11-30', 'Old lunch');

  const adapter = {
    execAsync: async (sql: string) => sqlite.exec(sql),
    runAsync: async (sql: string, ...args: (BindValue | BindValue[])[]) => sqlite.prepare(sql).run(...bind(args)),
    getAllAsync: async (sql: string, ...args: (BindValue | BindValue[])[]) => sqlite.prepare(sql).all(...bind(args)),
    getFirstAsync: async (sql: string, ...args: (BindValue | BindValue[])[]) => sqlite.prepare(sql).get(...bind(args)),
    withExclusiveTransactionAsync: async (callback: (transaction: SQLiteDatabase) => Promise<void>) => {
      sqlite.exec('BEGIN');
      try { await callback(db); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  db = adapter as unknown as SQLiteDatabase;
}

beforeEach(async () => {
  initializeLedger(4);
  await migrateDatabase(db);
});
afterEach(() => sqlite.close());

test('date-only filters total all matching expenses and keep credits separate', async () => {
  const report = await getEntryReport(db, month, 'date');
  expect(report.totals).toEqual({ count: 5, expensesPaise: 53650, creditsPaise: 200000, netPaise: 146350 });
  expect(report.groups.map(({ key, count, expensesPaise, creditsPaise }) => ({ key, count, expensesPaise, creditsPaise })))
    .toEqual([
      { key: '2026-12-17', count: 4, expensesPaise: 28650, creditsPaise: 200000 },
      { key: '2026-12-16', count: 1, expensesPaise: 25000, creditsPaise: 0 },
    ]);
});

test('a single date includes both endpoints and excludes other days', async () => {
  const report = await getEntryReport(db, { dateRange: { startDate: '2026-12-17', endDate: '2026-12-17' } }, 'date');
  expect(report.totals.count).toBe(4);
  expect(report.totals.expensesPaise).toBe(28650);
});

test('combines date, category, type, and case-insensitive note filters for rows and totals', async () => {
  const filters: EntryFilters = { ...month, categoryId: 'grocery', type: 'expense', search: 'RICE' };
  const report = await getEntryReport(db, filters, 'category');
  expect(report.entries.map((entry) => entry.id)).toEqual(['rice']);
  expect(report.totals).toEqual({ count: 1, expensesPaise: 12550, creditsPaise: 0, netPaise: -12550 });
  expect(await listEntries(db, filters)).toEqual(report.entries);
});

test('category view groups archived expenses and places uncategorized credits in their own group', async () => {
  const report = await getEntryReport(db, { ...month, limit: 2 }, 'category');
  expect(report.entries.map((entry) => entry.id)).toEqual(['lunch', 'dinner']);
  expect(report.groups.map(({ title, expensesPaise, creditsPaise }) => ({ title, expensesPaise, creditsPaise })))
    .toEqual([
      { title: 'Food', expensesPaise: 35100, creditsPaise: 0 },
      { title: 'Groceries', expensesPaise: 12550, creditsPaise: 0 },
      { title: 'Travel', expensesPaise: 6000, creditsPaise: 0 },
      { title: 'Credits', expensesPaise: 0, creditsPaise: 200000 },
    ]);
  expect(report.totals.count).toBe(5);
});

test('grand totals and group subtotals cover more than the first 50 loaded entries', async () => {
  const insert = sqlite.prepare(`INSERT INTO ledger_entries
    (id, type, amount_paise, category_id, entry_date, created_at, updated_at)
    VALUES (?, 'expense', 100, 'food', '2026-12-17', '2026-12-17', '2026-12-17')`);
  for (let index = 0; index < 60; index++) insert.run(`extra-${index}`);
  const firstPage = await getEntryReport(db, { ...month, limit: 50 }, 'category');
  const all = await getEntryReport(db, { ...month, limit: 100 }, 'category');
  expect(firstPage.entries).toHaveLength(50);
  expect(all.entries).toHaveLength(65);
  expect(firstPage.totals).toEqual(all.totals);
  expect(firstPage.groups).toEqual(all.groups);
  expect(firstPage.totals.expensesPaise).toBe(59650);
  expect(firstPage.groups[0]).toMatchObject({ count: 62, expensesPaise: 41100 });
});

test('all dates, credits only, and empty results have accurate totals', async () => {
  expect((await getEntryReport(db, {}, 'date')).totals.count).toBe(6);
  expect((await getEntryReport(db, { ...month, type: 'credit' }, 'category')).totals)
    .toEqual({ count: 1, expensesPaise: 0, creditsPaise: 200000, netPaise: 200000 });
  expect(await getEntryReport(db, { search: 'nothing matches' }, 'date'))
    .toEqual({ entries: [], groups: [], totals: { count: 0, expensesPaise: 0, creditsPaise: 0, netPaise: 0 } });
});

test('edits and deletes update the totals rather than leaving a stored total behind', async () => {
  sqlite.prepare("UPDATE ledger_entries SET amount_paise = 11100 WHERE id = 'lunch'").run();
  expect((await getEntryReport(db, month, 'category')).totals.expensesPaise).toBe(54650);
  sqlite.prepare("DELETE FROM ledger_entries WHERE id = 'lunch'").run();
  expect((await getEntryReport(db, month, 'category')).totals.expensesPaise).toBe(43550);
});

test('upgrades an existing ledger and preserves settings and templates on subsequent startups', async () => {
  sqlite.close();
  initializeLedger(1);
  sqlite.exec(`
    INSERT INTO app_settings (id, reminder_enabled, reminder_hour) VALUES (1, 1, 18);
    PRAGMA user_version = 1;
  `);
  await migrateDatabase(db);
  expect(await getMonthlyBudget(db)).toBeNull();
  const [lunch] = await listEntries(db, { search: 'Lunch', ...month });
  expect(lunch).toMatchObject({ id: 'lunch', amountPaise: 10100 });
  await setMonthlyBudget(db, 525050);
  expect(await saveExpenseTemplate(db, lunch)).toBe(true);
  expect(await saveExpenseTemplate(db, lunch)).toBe(false);
  await migrateDatabase(db);
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 });
  expect(sqlite.prepare('SELECT reminder_enabled, reminder_hour FROM app_settings').get())
    .toEqual({ reminder_enabled: 1, reminder_hour: 18 });
  expect(await getMonthlyBudget(db)).toBe(525050);
  expect(await listExpenseTemplates(db)).toEqual([
    { id: expect.any(String), categoryId: 'food', amountPaise: 10100, note: 'Lunch', paymentMethod: null },
  ]);
});

test('undo restores the exact transaction and leaves the report total unchanged', async () => {
  const before = await getEntryReport(db, month, 'date');
  const deleted = await deleteEntry(db, 'travel');
  expect(deleted?.categoryId).toBe('travel');
  expect((await getEntryReport(db, month, 'date')).totals.expensesPaise).toBe(47650);
  await restoreDeletedEntry(db, deleted!);
  expect(await getEntryReport(db, month, 'date')).toEqual(before);
});

test('upgrades version two while keeping its saved budget and template', async () => {
  sqlite.close();
  initializeLedger(2);
  sqlite.exec(`
    INSERT INTO app_settings (id, monthly_budget_paise) VALUES (1, 70000);
    INSERT INTO expense_templates (id, category_id, amount_paise, note) VALUES ('t', 'food', 100, 'Snack');
  `);
  await migrateDatabase(db);
  expect(await getMonthlyBudget(db)).toBe(70000);
  expect(await listExpenseTemplates(db)).toEqual([{
    id: 't', categoryId: 'food', amountPaise: 100, note: 'Snack', paymentMethod: null,
  }]);
  expect((await listEntries(db, { search: 'Dinner' }))[0].paymentMethod).toBeNull();
});

test('monthly reports compare matching days and separate payment spending from credits', async () => {
  sqlite.exec("UPDATE ledger_entries SET payment_method = 'upi' WHERE id IN ('lunch', 'credit')");
  await saveCategoryBudget(db, 'food', 40000);
  const { range, previous } = getReportPeriod(getDateRange('month', new Date(2026, 11, 17)), false, '2026-12-17');
  const report = await getSpendingReport(db, range, previous);
  expect(report.summary.period).toMatchObject({ expensesPaise: 53650, creditsPaise: 200000, averageDailyPaise: 3156 });
  expect(report.previousExpensesPaise).toBe(0); // The previous month fixture is after the comparable cutoff.
  expect(report.payments).toContainEqual({ method: 'upi', spentPaise: 10100, receivedPaise: 200000 });
  expect(report.budgets).toEqual([{ categoryId: 'food', amountPaise: 40000 }]);
  expect((await getEntryReport(db, { ...month, paymentMethod: 'unspecified' }, 'category')).totals)
    .toMatchObject({ count: 3, expensesPaise: 43550, creditsPaise: 0 });
});

test('the retirement migration preserves posted transactions, budgets, and templates', async () => {
  sqlite.close();
  initializeLedger(4);
  sqlite.exec(`
    INSERT INTO app_settings (id, monthly_budget_paise) VALUES (1, 70000);
    INSERT INTO money_accounts VALUES ('cash', 'Cash wallet', 'cash');
    UPDATE ledger_entries SET account_id = 'cash', payment_method = 'upi' WHERE id = 'lunch';
    INSERT INTO ledger_entries (id, type, amount_paise, category_id, entry_date, note, created_at, updated_at)
      VALUES ('recurring:bill:2026-12-12', 'expense', 5000, 'food', '2026-12-12', 'Posted bill', '2026-12-12', '2026-12-12');
    INSERT INTO account_transfers (id, from_account_id, to_account_id, amount_paise, entry_date, created_at)
      VALUES ('transfer', 'main-account', 'cash', 20000, '2026-12-17', '2026-12-17');
    INSERT INTO savings_goals (id, name, target_paise, saved_paise) VALUES ('goal', 'Travel', 9000, 1000);
    INSERT INTO recurring_expenses (id, category_id, amount_paise, interval, anchor_day, next_date)
      VALUES ('bill', 'food', 5000, 'monthly', 12, '2026-12-12');
    INSERT INTO expense_shares (id, person, direction, expense_id, amount_paise, created_at)
      VALUES ('share', 'Sam', 'owedToYou', 'lunch', 6000, '2026-12-17');
    INSERT INTO expense_templates (id, category_id, amount_paise, note, account_id)
      VALUES ('t', 'food', 500, 'Snack', 'cash');
  `);
  const before = await getEntryReport(db, month, 'date');
  await migrateDatabase(db);
  expect(await getEntryReport(db, month, 'date')).toEqual(before);
  expect(await getMonthlyBudget(db)).toBe(70000);
  expect(await listExpenseTemplates(db)).toEqual([
    { id: 't', categoryId: 'food', amountPaise: 500, note: 'Snack', paymentMethod: null },
  ]);
  expect(sqlite.prepare(`SELECT name FROM sqlite_schema
    WHERE name IN ('money_accounts', 'account_transfers', 'savings_goals', 'expense_shares', 'recurring_expenses')`).all())
    .toEqual([]);
  expect(sqlite.prepare('SELECT record_type FROM retired_planning_archive ORDER BY record_type').all())
    .toEqual(['accounts', 'entry_accounts', 'goals', 'schedules', 'shares', 'template_accounts', 'transfers']
      .map((record_type) => ({ record_type })));
  expect(await updateEntry(db, 'lunch', {
    type: 'expense', categoryId: 'food', entryDate: '2026-12-17', amountPaise: 500, paymentMethod: 'upi',
  })).toMatchObject({ amountPaise: 500, paymentMethod: 'upi' });
  expect(await deleteEntry(db, 'lunch')).toMatchObject({ id: 'lunch' });
  await migrateDatabase(db);
  expect((await listEntries(db, { search: 'Posted bill' }))).toHaveLength(1);
});
