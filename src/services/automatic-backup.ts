import * as BackgroundTask from 'expo-background-task';
import { StorageAccessFramework } from 'expo-file-system/legacy';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { DATABASE_NAME } from '@/db/schema';
import { saveBackupInFolder } from '@/services/backup';
import { toLocalDateString } from '@/utils/dates';

const TASK_NAME = 'amounttracker-daily-backup';
const CLAIM_TIMEOUT_MS = 15 * 60 * 1000;

interface BackupStatus {
  folder: string | null;
  lastAt: string | null;
  error: string | null;
}

export function getAutomaticBackupStatus(db: SQLiteDatabase): Promise<BackupStatus | null> {
  return db.getFirstAsync<BackupStatus>(
    'SELECT backup_folder AS folder, backup_completed_at AS lastAt, backup_error AS error FROM device_preferences WHERE id = 1',
  );
}

export async function runAutomaticBackup(db: SQLiteDatabase, force = false, now = new Date()): Promise<string | null> {
  if (Platform.OS !== 'android') return null;
  const claim = now.toISOString();
  const day = toLocalDateString(now);
  const cutoff = new Date(now.getTime() - CLAIM_TIMEOUT_MS).toISOString();
  const row = await db.getFirstAsync<{ folder: string }>(
    `UPDATE device_preferences SET backup_claim = ?
     WHERE id = 1 AND backup_folder IS NOT NULL AND (backup_claim IS NULL OR backup_claim < ?)
       AND (? = 1 OR backup_day IS NULL OR backup_day <> ?)
     RETURNING backup_folder AS folder`, claim, cutoff, force ? 1 : 0, day,
  );
  if (!row) return null;
  try {
    const filename = await saveBackupInFolder(db, row.folder, true);
    await db.runAsync(
      `UPDATE device_preferences SET backup_claim = NULL, backup_day = ?, backup_completed_at = ?, backup_error = NULL
       WHERE id = 1 AND backup_claim = ?`, day, claim, claim,
    );
    return filename;
  } catch (error) {
    await db.runAsync(
      'UPDATE device_preferences SET backup_claim = NULL, backup_error = ? WHERE id = 1 AND backup_claim = ?',
      'Could not save to the selected folder. Check folder access and try again.', claim,
    );
    throw error;
  }
}

export async function chooseAutomaticBackupFolder(db: SQLiteDatabase): Promise<{
  enabled: boolean; backgroundRegistered: boolean;
}> {
  const permission = await StorageAccessFramework.requestDirectoryPermissionsAsync(
    StorageAccessFramework.getUriForDirectoryInRoot('Download'),
  );
  if (!permission.granted) return { enabled: false, backgroundRegistered: false };
  await db.runAsync(
    `UPDATE device_preferences
     SET backup_folder = ?, backup_day = NULL, backup_claim = NULL, backup_completed_at = NULL, backup_error = NULL
     WHERE id = 1`, permission.directoryUri,
  );
  const backgroundRegistered = await ensureAutomaticBackupRegistration(db).catch(() => false);
  return { enabled: true, backgroundRegistered };
}

export async function ensureAutomaticBackupRegistration(db: SQLiteDatabase): Promise<boolean> {
  if (Platform.OS !== 'android' || !(await getAutomaticBackupStatus(db))?.folder) return false;
  if (await TaskManager.isTaskRegisteredAsync(TASK_NAME)) return true;
  if (await BackgroundTask.getStatusAsync() !== BackgroundTask.BackgroundTaskStatus.Available) return false;
  await BackgroundTask.registerTaskAsync(TASK_NAME, { minimumInterval: 24 * 60 });
  return true;
}

export async function disableAutomaticBackup(db: SQLiteDatabase): Promise<void> {
  await db.runAsync(
    `UPDATE device_preferences
     SET backup_folder = NULL, backup_day = NULL, backup_claim = NULL, backup_completed_at = NULL, backup_error = NULL
     WHERE id = 1`,
  );
  if (await TaskManager.isTaskRegisteredAsync(TASK_NAME)) await BackgroundTask.unregisterTaskAsync(TASK_NAME);
}

if (Platform.OS === 'android' && !TaskManager.isTaskDefined(TASK_NAME)) {
  TaskManager.defineTask(TASK_NAME, async ({ error }) => {
    if (error) return BackgroundTask.BackgroundTaskResult.Failed;
    const db = await openDatabaseAsync(DATABASE_NAME, { useNewConnection: true }).catch(() => null);
    if (!db) return BackgroundTask.BackgroundTaskResult.Failed;
    try {
      await runAutomaticBackup(db);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    } finally {
      await db.closeAsync().catch(() => undefined);
    }
  });
}
