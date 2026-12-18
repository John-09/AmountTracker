import type { SQLiteDatabase } from 'expo-sqlite';

import { DASHBOARD_SECTIONS, type AppSettings, type DashboardSection, type ReminderSettings } from '@/types';

import { type AppSettingsRow, mapSettings } from './mappers';

export async function getSettings(db: SQLiteDatabase): Promise<AppSettings> {
  const row = await db.getFirstAsync<AppSettingsRow>('SELECT * FROM app_settings WHERE id = 1');
  if (!row) throw new Error('App settings are unavailable.');
  return mapSettings(row);
}

export async function updateReminderSettings(
  db: SQLiteDatabase,
  settings: ReminderSettings,
): Promise<void> {
  if (settings.reminderHour < 0 || settings.reminderHour > 23) {
    throw new Error('Choose a valid reminder hour.');
  }
  if (settings.reminderMinute < 0 || settings.reminderMinute > 59) {
    throw new Error('Choose a valid reminder minute.');
  }
  const message = settings.reminderMessage.trim() || 'Add expense for today.';
  await db.runAsync(
    `UPDATE app_settings
     SET reminder_enabled = ?, reminder_hour = ?, reminder_minute = ?, reminder_message = ?
     WHERE id = 1`,
    settings.reminderEnabled ? 1 : 0,
    settings.reminderHour,
    settings.reminderMinute,
    message,
  );
}

export async function setLastBackupAt(db: SQLiteDatabase, timestamp: string): Promise<void> {
  await db.runAsync('UPDATE app_settings SET last_backup_at = ? WHERE id = 1', timestamp);
}

export async function getMonthlyBudget(db: SQLiteDatabase): Promise<number | null> {
  const row = await db.getFirstAsync<{ monthly_budget_paise: number | null }>(
    'SELECT monthly_budget_paise FROM app_settings WHERE id = 1',
  );
  return row?.monthly_budget_paise ?? null;
}

export async function setMonthlyBudget(db: SQLiteDatabase, amountPaise: number | null): Promise<void> {
  if (amountPaise !== null && (!Number.isSafeInteger(amountPaise) || amountPaise <= 0)) {
    throw new Error('Enter a budget greater than zero.');
  }
  await db.runAsync('UPDATE app_settings SET monthly_budget_paise = ? WHERE id = 1', amountPaise);
}

export async function getDashboardSections(db: SQLiteDatabase): Promise<DashboardSection[]> {
  const row = await db.getFirstAsync<{ dashboard_sections: number }>('SELECT dashboard_sections FROM app_settings WHERE id = 1');
  return DASHBOARD_SECTIONS.filter((_, index) => Boolean((row?.dashboard_sections ?? 7) & (1 << index)));
}

export async function setDashboardSections(db: SQLiteDatabase, sections: readonly DashboardSection[]): Promise<void> {
  const mask = DASHBOARD_SECTIONS.reduce((value, section, index) => value | (sections.includes(section) ? 1 << index : 0), 0);
  await db.runAsync('UPDATE app_settings SET dashboard_sections = ? WHERE id = 1', mask);
}
