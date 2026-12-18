import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import { listCategoryBudgets } from '@/db/repositories/category-budgets';
import { listCategories } from '@/db/repositories/categories';
import { listEntries } from '@/db/repositories/entries';
import { getDashboardSections, getMonthlyBudget, getSettings, setDashboardSections, setLastBackupAt, setMonthlyBudget } from '@/db/repositories/settings';
import { listExpenseTemplates } from '@/db/repositories/templates';
import { cancelAllTrackedReminders, syncReminderSchedule } from '@/services/notifications';
import { DASHBOARD_SECTIONS, PAYMENT_METHODS, type BackupPayload } from '@/types';
import { isValidLocalDate } from '@/utils/dates';

const timestampSchema = z.string().refine((value) => Number.isFinite(Date.parse(value)), {
  message: 'Backup contains an invalid timestamp.',
});

const categorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  icon: z.string().min(1),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Backup contains an invalid category color.'),
  sortOrder: z.number().int().nonnegative(),
  isDefault: z.boolean(),
  isArchived: z.boolean(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();

const entrySchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(['credit', 'expense']),
    amountPaise: z.number().int().positive(),
    categoryId: z.string().min(1).nullable(),
    categoryName: z.string().nullable(),
    categoryIcon: z.string().nullable(),
    categoryColor: z.string().nullable(),
    paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
    entryDate: z.string().refine(isValidLocalDate, 'Backup contains an invalid entry date.'),
    note: z.string().nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .refine(
    (entry) =>
      (entry.type === 'expense' && entry.categoryId !== null) ||
      (entry.type === 'credit' && entry.categoryId === null),
    { message: 'Backup contains an invalid entry category.' },
  );

const settingsSchema = z.object({
  currency: z.literal('INR'),
  locale: z.literal('en-IN'),
  reminderEnabled: z.boolean(),
  reminderHour: z.number().int().min(0).max(23),
  reminderMinute: z.number().int().min(0).max(59),
  reminderMessage: z.string(),
  lastBackupAt: timestampSchema.nullable(),
}).strict();

const backupFields = {
  exportedAt: timestampSchema,
  categories: z.array(categorySchema),
  entries: z.array(entrySchema),
  settings: settingsSchema,
};

const templateSchema = z.object({
  id: z.string().min(1),
  categoryId: z.string().min(1),
  amountPaise: z.number().int().positive(),
  note: z.string(),
  paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
});

const planningFields = {
  monthlyBudgetPaise: z.number().int().positive().nullable(),
  expenseTemplates: z.array(templateSchema),
};

const budgetSchema = z.strictObject({
  categoryId: z.string().min(1),
  amountPaise: z.number().int().positive(),
});

const reportingFields = {
  categoryBudgets: z.array(budgetSchema),
  dashboardSections: z.array(z.enum(DASHBOARD_SECTIONS)),
};

// Legacy files can contain retired fields. Restore only the fields used by the live ledger.
const backupSchema = z.discriminatedUnion('schemaVersion', [
  z.strictObject({ ...backupFields, schemaVersion: z.literal(1) }),
  z.strictObject({ ...backupFields, ...planningFields, schemaVersion: z.literal(2) }),
  z.object({ ...backupFields, ...planningFields, ...reportingFields, schemaVersion: z.literal(3) }),
  z.object({ ...backupFields, ...planningFields, ...reportingFields, schemaVersion: z.literal(4) }),
  z.strictObject({ ...backupFields, ...planningFields, ...reportingFields, schemaVersion: z.literal(5) }),
])
  .superRefine((backup, context) => {
    const categoryIds = new Set(backup.categories.map((category) => category.id));
    if (categoryIds.size !== backup.categories.length) {
      context.addIssue({ code: 'custom', message: 'Backup contains duplicate category IDs.' });
    }
    const categoryNames = new Set(backup.categories.map((category) => category.name.trim().toLowerCase()));
    if (categoryNames.size !== backup.categories.length) {
      context.addIssue({ code: 'custom', message: 'Backup contains duplicate category names.' });
    }
    const uniqueEntryIds = new Set(backup.entries.map((entry) => entry.id));
    if (uniqueEntryIds.size !== backup.entries.length) {
      context.addIssue({ code: 'custom', message: 'Backup contains duplicate entry IDs.' });
    }
    for (const entry of backup.entries) {
      if (entry.categoryId && !categoryIds.has(entry.categoryId)) {
        context.addIssue({ code: 'custom', message: 'An expense references a missing category.' });
      }
    }
    if (backup.schemaVersion !== 1) {
      const templateIds = new Set<string>();
      const details = new Set<string>();
      for (const template of backup.expenseTemplates) {
        const key = JSON.stringify([template.categoryId, template.amountPaise, template.note]);
        if (templateIds.has(template.id) || details.has(key)) {
          context.addIssue({ code: 'custom', message: 'Backup contains duplicate expense templates.' });
        }
        if (!categoryIds.has(template.categoryId)) {
          context.addIssue({ code: 'custom', message: 'An expense template references a missing category.' });
        }
        templateIds.add(template.id);
        details.add(key);
      }
    }
    if ('categoryBudgets' in backup) {
      const budgetIds = new Set<string>();
      for (const budget of backup.categoryBudgets) {
        if (!categoryIds.has(budget.categoryId) || budgetIds.has(budget.categoryId)) {
          context.addIssue({ code: 'custom', message: 'Backup contains a missing or duplicate budget category.' });
        }
        budgetIds.add(budget.categoryId);
      }
    }
  });

async function buildBackupPayload(db: SQLiteDatabase): Promise<BackupPayload> {
  const exportedAt = new Date().toISOString();
  let payload: BackupPayload | undefined;
  await db.withExclusiveTransactionAsync(async (transaction) => {
    payload = {
      schemaVersion: 5,
      exportedAt,
      categories: await listCategories(transaction, true),
      entries: await listEntries(transaction),
      settings: { ...await getSettings(transaction), lastBackupAt: exportedAt },
      monthlyBudgetPaise: await getMonthlyBudget(transaction),
      expenseTemplates: await listExpenseTemplates(transaction),
      categoryBudgets: await listCategoryBudgets(transaction),
      dashboardSections: await getDashboardSections(transaction),
    };
  });
  return payload!;
}

function writeBackupFile(payload: BackupPayload, filename: string): File {
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true, intermediates: true });
  file.write(JSON.stringify(payload, null, 2));
  return file;
}

function backupBaseName(exportedAt: string): string {
  const timestamp = exportedAt
    .replace(/[-:]/g, '')
    .replace('T', '-')
    .slice(0, 15);
  return `amounttracker-backup-${timestamp}`;
}

/**
 * Opens Android's own folder picker and writes a durable, user-visible JSON file.
 * The returned name is null when the user closes the picker without choosing a folder.
 */
export async function saveFullBackupToDevice(db: SQLiteDatabase): Promise<string | null> {
  const { StorageAccessFramework } = LegacyFileSystem;
  const downloadsUri = StorageAccessFramework.getUriForDirectoryInRoot('Download');
  const permission = await StorageAccessFramework.requestDirectoryPermissionsAsync(downloadsUri);
  if (!permission.granted) return null;

  return saveBackupInFolder(db, permission.directoryUri);
}

export async function saveBackupInFolder(db: SQLiteDatabase, directoryUri: string, automatic = false): Promise<string> {
  const { StorageAccessFramework } = LegacyFileSystem;
  const payload = await buildBackupPayload(db);
  const baseName = backupBaseName(payload.exportedAt) + (automatic ? '-auto' : '');
  const fileUri = await StorageAccessFramework.createFileAsync(directoryUri, baseName, 'application/json');
  try {
    await StorageAccessFramework.writeAsStringAsync(fileUri, JSON.stringify(payload, null, 2));
  } catch (error) {
    await StorageAccessFramework.deleteAsync(fileUri, { idempotent: true }).catch(() => undefined);
    throw error;
  }
  await setLastBackupAt(db, payload.exportedAt);
  return `${baseName}.json`;
}

export async function exportFullBackup(db: SQLiteDatabase): Promise<void> {
  const payload = await buildBackupPayload(db);
  const file = writeBackupFile(payload, `${backupBaseName(payload.exportedAt)}.json`);

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('File sharing is unavailable on this device.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Back up AmountTracker',
    UTI: 'public.json',
  });
  await setLastBackupAt(db, payload.exportedAt);
}

async function createSafetyBackup(db: SQLiteDatabase): Promise<void> {
  const payload = await buildBackupPayload(db);
  writeBackupFile(payload, 'amounttracker-before-restore.json');
}

async function replaceFromBackup(db: SQLiteDatabase, payload: z.infer<typeof backupSchema>): Promise<void> {
  await db.withExclusiveTransactionAsync(async (transaction) => {
    await transaction.runAsync('DELETE FROM scheduled_reminders');
    await transaction.runAsync('DELETE FROM expense_templates');
    await transaction.runAsync('DELETE FROM category_budgets');
    await transaction.runAsync('DELETE FROM ledger_entries');
    await transaction.runAsync('DELETE FROM categories');

    for (const category of payload.categories) {
      await transaction.runAsync(
        `INSERT INTO categories
          (id, name, icon, color, sort_order, is_default, is_archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        category.id,
        category.name,
        category.icon,
        category.color,
        category.sortOrder,
        category.isDefault ? 1 : 0,
        category.isArchived ? 1 : 0,
        category.createdAt,
        category.updatedAt,
      );
    }

    for (const entry of payload.entries) {
      await transaction.runAsync(
        `INSERT INTO ledger_entries
          (id, type, amount_paise, category_id, entry_date, note, created_at, updated_at, payment_method)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        entry.id,
        entry.type,
        entry.amountPaise,
        entry.categoryId,
        entry.entryDate,
        entry.note,
        entry.createdAt,
        entry.updatedAt,
        entry.paymentMethod ?? null,
      );
    }

    await transaction.runAsync(
      `UPDATE app_settings SET
        currency = ?, locale = ?, reminder_enabled = ?, reminder_hour = ?,
        reminder_minute = ?, reminder_message = ?, last_backup_at = ?
       WHERE id = 1`,
      payload.settings.currency,
      payload.settings.locale,
      payload.settings.reminderEnabled ? 1 : 0,
      payload.settings.reminderHour,
      payload.settings.reminderMinute,
      payload.settings.reminderMessage || 'Add expense for today.',
      payload.settings.lastBackupAt,
    );
    await setMonthlyBudget(transaction, payload.schemaVersion !== 1 ? payload.monthlyBudgetPaise : null);
    await setDashboardSections(transaction, 'dashboardSections' in payload ? payload.dashboardSections : DASHBOARD_SECTIONS);
    if (payload.schemaVersion !== 1) {
      for (const template of payload.expenseTemplates) {
        await transaction.runAsync(
          'INSERT INTO expense_templates (id, category_id, amount_paise, note, payment_method) VALUES (?, ?, ?, ?, ?)',
          template.id, template.categoryId, template.amountPaise, template.note, template.paymentMethod ?? null,
        );
      }
    }
    if ('categoryBudgets' in payload) {
      for (const budget of payload.categoryBudgets) {
        await transaction.runAsync('INSERT INTO category_budgets (category_id, amount_paise) VALUES (?, ?)',
          budget.categoryId, budget.amountPaise);
      }
    }
  });
}

export async function pickAndRestoreBackup(db: SQLiteDatabase): Promise<boolean> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/json',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) return false;

  const text = await new File(result.assets[0].uri).text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }

  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'This is not a valid AmountTracker backup.');
  }

  await createSafetyBackup(db);
  await cancelAllTrackedReminders(db);
  try {
    await replaceFromBackup(db, parsed.data);
  } finally {
    await syncReminderSchedule(db).catch(() => undefined);
  }
  return true;
}
