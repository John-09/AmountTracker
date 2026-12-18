import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { INITIAL_SCHEMA_SQL, MONEY_SCHEMA_SQL, PLANNING_SCHEMA_SQL, REPORTING_SCHEMA_SQL } from '@/db/schema';
import { getAutomaticBackupStatus, runAutomaticBackup } from '@/services/automatic-backup';
import { saveBackupInFolder } from '@/services/backup';

jest.mock('expo-background-task', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-task-manager', () => ({ isTaskDefined: () => true }));
jest.mock('@/services/backup', () => ({ saveBackupInFolder: jest.fn() }));

type Bind = number | string | null;
interface TestSqlite {
  exec: (sql: string) => void;
  close: () => void;
  prepare: (sql: string) => {
    get: (...params: Bind[]) => unknown;
    run: (...params: Bind[]) => { changes: number };
  };
}
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => TestSqlite };
const write = jest.mocked(saveBackupInFolder);
const folder = 'content://mock/document/amounttracker';
let sqlite: TestSqlite;
let db: SQLiteDatabase;

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  write.mockReset().mockResolvedValue('automatic.json');
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(INITIAL_SCHEMA_SQL + PLANNING_SCHEMA_SQL + REPORTING_SCHEMA_SQL + MONEY_SCHEMA_SQL);
  db = {
    getFirstAsync: async (sql: string, ...params: Bind[]) => sqlite.prepare(sql).get(...params),
    runAsync: async (sql: string, ...params: Bind[]) => sqlite.prepare(sql).run(...params),
  } as unknown as SQLiteDatabase;
});

afterEach(() => {
  sqlite.close();
  jest.restoreAllMocks();
});

test('a user-selected folder is required and simultaneous runs produce one daily copy', async () => {
  const morning = new Date(2026, 11, 18, 9);
  expect(await runAutomaticBackup(db, false, morning)).toBeNull();
  sqlite.prepare('UPDATE device_preferences SET backup_folder = ? WHERE id = 1').run(folder);

  const results = await Promise.all([runAutomaticBackup(db, false, morning), runAutomaticBackup(db, false, morning)]);
  expect(results).toEqual(['automatic.json', null]);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith(db, folder, true);
  expect(await runAutomaticBackup(db, false, new Date(2026, 11, 18, 21))).toBeNull();
  expect(await runAutomaticBackup(db, false, new Date(2026, 11, 19, 9))).toBe('automatic.json');
  expect(write).toHaveBeenCalledTimes(2);
});

test('a failed write releases the claim and a retry clears the error', async () => {
  const now = new Date(2026, 11, 18, 9);
  sqlite.prepare('UPDATE device_preferences SET backup_folder = ? WHERE id = 1').run(folder);
  write.mockRejectedValueOnce(new Error('Folder permission lost'));
  await expect(runAutomaticBackup(db, false, now)).rejects.toThrow('permission lost');
  expect(await getAutomaticBackupStatus(db)).toMatchObject({ lastAt: null, error: expect.any(String) });
  expect(await runAutomaticBackup(db, false, now)).toBe('automatic.json');
  expect(await getAutomaticBackupStatus(db)).toMatchObject({ lastAt: now.toISOString(), error: null });
});
