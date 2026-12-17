import type { SQLiteDatabase } from 'expo-sqlite';

import { getEntryReport, listEntries } from '@/db/repositories/entries';
import { INITIAL_SCHEMA_SQL } from '@/db/schema';
import type { EntryFilters } from '@/types';

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));

interface TestSQLite {
  exec: (sql: string) => void;
  close: () => void;
  prepare: (sql: string) => {
    all: (...params: (string | number | null)[]) => unknown[];
    get: (...params: (string | number | null)[]) => unknown;
    run: (...params: (string | number | null)[]) => unknown;
  };
}
// Node 24's real SQLite engine verifies the SQL without mocking its results.
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => TestSQLite };

const month: EntryFilters = { dateRange: { startDate: '2026-12-01', endDate: '2026-12-31' } };
let sqlite: TestSQLite;
let db: SQLiteDatabase;

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(INITIAL_SCHEMA_SQL);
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
    getAllAsync: async (sql: string, params: unknown[] = []) => sqlite.prepare(sql).all(...params as (string | number | null)[]),
    getFirstAsync: async (sql: string, params: unknown[] = []) => sqlite.prepare(sql).get(...params as (string | number | null)[]),
    withExclusiveTransactionAsync: async (callback: (transaction: SQLiteDatabase) => Promise<void>) => {
      sqlite.exec('BEGIN');
      try { await callback(db); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  db = adapter as unknown as SQLiteDatabase;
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
