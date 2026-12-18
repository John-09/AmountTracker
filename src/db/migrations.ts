import type { SQLiteDatabase } from 'expo-sqlite';

import { seedDefaults } from './seed';
import {
  DATABASE_VERSION, INITIAL_SCHEMA_SQL, LEGACY_DEFAULT_ACCOUNT_ID, MONEY_SCHEMA_SQL, PLANNING_SCHEMA_SQL,
  REPORTING_SCHEMA_SQL, RETIRE_PLANNING_SCHEMA_SQL,
} from './schema';

async function archiveRetiredPlanningRecords(db: SQLiteDatabase): Promise<void> {
  // Keep one local copy of retired data without retaining relationships to the live ledger.
  await db.execAsync(`
    CREATE TABLE retired_planning_archive (
      record_type TEXT PRIMARY KEY NOT NULL,
      records_json TEXT NOT NULL
    );
  `);
  const defaultAccount = LEGACY_DEFAULT_ACCOUNT_ID;
  const sources = [
    ['accounts', "SELECT * FROM money_accounts WHERE id <> ? OR name <> 'Main account' OR kind <> 'other'", defaultAccount],
    ['transfers', 'SELECT * FROM account_transfers'],
    ['goals', 'SELECT * FROM savings_goals'],
    ['shares', 'SELECT * FROM expense_shares'],
    ['schedules', 'SELECT * FROM recurring_expenses'],
    ['entry_accounts', 'SELECT id, account_id FROM ledger_entries WHERE account_id <> ?', defaultAccount],
    ['template_accounts', 'SELECT id, account_id FROM expense_templates WHERE account_id <> ?', defaultAccount],
  ] as const;
  for (const [type, sql, ...params] of sources) {
    const rows = await db.getAllAsync(sql, params);
    if (rows.length) {
      await db.runAsync('INSERT INTO retired_planning_archive (record_type, records_json) VALUES (?, ?)',
        type, JSON.stringify(rows));
    }
  }
}

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL;');
  await db.execAsync('PRAGMA foreign_keys = ON;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let currentVersion = row?.user_version ?? 0;

  if (currentVersion > DATABASE_VERSION) {
    throw new Error('This database was created by a newer version of AmountTracker.');
  }

  const migrations = [
    INITIAL_SCHEMA_SQL, PLANNING_SCHEMA_SQL, REPORTING_SCHEMA_SQL, MONEY_SCHEMA_SQL, RETIRE_PLANNING_SCHEMA_SQL,
  ];
  while (currentVersion < DATABASE_VERSION) {
    const nextVersion = currentVersion + 1;
    await db.withExclusiveTransactionAsync(async (transaction) => {
      if (nextVersion === 5) await archiveRetiredPlanningRecords(transaction);
      await transaction.execAsync(migrations[currentVersion]);
      await transaction.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        nextVersion,
        new Date().toISOString(),
      );
      await transaction.execAsync(`PRAGMA user_version = ${nextVersion};`);
    });
    currentVersion = nextVersion;
  }

  await seedDefaults(db);
}
