import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import { listCategories } from '@/db/repositories/categories';
import { listEntries } from '@/db/repositories/entries';
import { listMerchantCategoryRules } from '@/db/repositories/merchant-rules';
import { getSettings, setLastBackupAt } from '@/db/repositories/settings';
import {
  listProcessedFingerprints,
  listTransactionCandidates,
} from '@/db/repositories/transaction-candidates';
import { cancelAllTrackedReminders, syncReminderSchedule } from '@/services/notifications';
import type { BackupPayload } from '@/types';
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

const legacyEntryFields = {
  id: z.string().min(1),
  type: z.enum(['credit', 'expense']),
  amountPaise: z.number().int().positive(),
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  categoryIcon: z.string().nullable(),
  categoryColor: z.string().nullable(),
  entryDate: z.string().refine(isValidLocalDate, 'Backup contains an invalid entry date.'),
  note: z.string().nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
};

function hasValidEntryCategory(entry: { type: 'credit' | 'expense'; categoryId: string | null }) {
  return (
    (entry.type === 'expense' && entry.categoryId !== null) ||
    (entry.type === 'credit' && entry.categoryId === null)
  );
}

const entrySchema = z
  .object({ ...legacyEntryFields, sourceTransactionId: z.string().nullable() })
  .strict()
  .refine(hasValidEntryCategory, { message: 'Backup contains an invalid entry category.' });

const settingsSchema = z.object({
  currency: z.literal('INR'),
  locale: z.literal('en-IN'),
  reminderEnabled: z.boolean(),
  reminderHour: z.number().int().min(0).max(23),
  reminderMinute: z.number().int().min(0).max(59),
  reminderMessage: z.string(),
  lastBackupAt: timestampSchema.nullable(),
}).strict();

const transactionCandidateSchema = z.object({
  id: z.string().min(1),
  amountPaise: z.number().int().positive(),
  currency: z.literal('INR'),
  direction: z.enum(['DEBIT', 'CREDIT', 'UNKNOWN']),
  status: z.enum(['SUCCESS', 'FAILED', 'PENDING', 'UNKNOWN']),
  merchantRaw: z.string().nullable(),
  merchantNormalized: z.string().nullable(),
  transactionReference: z.string().nullable(),
  accountHint: z.string().nullable(),
  sourcePackage: z.string().min(1),
  sourceType: z.enum(['PAYMENT_APP', 'BANK_APP', 'SMS_NOTIFICATION', 'UNKNOWN']),
  paymentMethod: z.enum(['UPI', 'CARD', 'BANK_TRANSFER', 'UNKNOWN']),
  occurredAt: z.number().int().nonnegative(),
  detectedAt: z.number().int().nonnegative(),
  rawFingerprint: z.string().min(1),
  canonicalFingerprint: z.string().min(1),
  notificationKey: z.string().nullable(),
  processingState: z.enum([
    'PENDING_REVIEW',
    'AUTO_ADDED',
    'CONFIRMED',
    'IGNORED',
    'DUPLICATE',
    'REJECTED',
  ]),
  duplicateOf: z.string().nullable(),
  expenseEntryId: z.string().nullable(),
  sourcePackages: z.array(z.string().min(1)),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();

const merchantRuleSchema = z.object({
  id: z.string().min(1),
  merchantNormalized: z.string().min(1),
  categoryId: z.string().min(1),
  categoryName: z.string().optional(),
  categoryColor: z.string().optional(),
  categoryIcon: z.string().optional(),
  categoryIsArchived: z.boolean().optional(),
  autoAdd: z.boolean(),
  createdByUser: z.boolean(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();

const processedFingerprintSchema = z.object({
  rawFingerprint: z.string().min(1),
  candidateId: z.string().nullable(),
  outcome: z.enum(['CANDIDATE', 'DUPLICATE', 'REJECTED', 'UNSUPPORTED']),
  sourcePackage: z.string().min(1),
  sourceType: z.enum(['PAYMENT_APP', 'BANK_APP', 'SMS_NOTIFICATION', 'UNKNOWN']),
  notificationKey: z.string().nullable(),
  postedAt: z.number().int().nonnegative(),
  processedAt: timestampSchema,
}).strict();

const backupSchemaV2 = z
  .object({
    schemaVersion: z.literal(2),
    exportedAt: timestampSchema,
    categories: z.array(categorySchema),
    entries: z.array(entrySchema),
    settings: settingsSchema,
    transactionCandidates: z.array(transactionCandidateSchema),
    merchantCategoryRules: z.array(merchantRuleSchema),
    processedNotificationFingerprints: z.array(processedFingerprintSchema),
  })
  .strict()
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

    const candidateIds = new Set(backup.transactionCandidates.map((candidate) => candidate.id));
    if (candidateIds.size !== backup.transactionCandidates.length) {
      context.addIssue({ code: 'custom', message: 'Backup contains duplicate transaction candidate IDs.' });
    }
    const rawFingerprints = new Set(
      backup.transactionCandidates.map((candidate) => candidate.rawFingerprint),
    );
    if (rawFingerprints.size !== backup.transactionCandidates.length) {
      context.addIssue({ code: 'custom', message: 'Backup contains duplicate candidate fingerprints.' });
    }
    const references = backup.transactionCandidates
      .map((candidate) => candidate.transactionReference)
      .filter((reference): reference is string => reference !== null);
    if (new Set(references).size !== references.length) {
      context.addIssue({ code: 'custom', message: 'Backup contains duplicate transaction references.' });
    }
    for (const candidate of backup.transactionCandidates) {
      if (candidate.duplicateOf && !candidateIds.has(candidate.duplicateOf)) {
        context.addIssue({ code: 'custom', message: 'A transaction candidate references a missing duplicate.' });
      }
      if (candidate.duplicateOf === candidate.id) {
        context.addIssue({ code: 'custom', message: 'A transaction candidate cannot duplicate itself.' });
      }
      if (candidate.expenseEntryId && !uniqueEntryIds.has(candidate.expenseEntryId)) {
        context.addIssue({ code: 'custom', message: 'A transaction candidate references a missing expense.' });
      }
    }

    const sourceTransactionIds = backup.entries
      .map((entry) => entry.sourceTransactionId)
      .filter((id): id is string => id !== null);
    if (new Set(sourceTransactionIds).size !== sourceTransactionIds.length) {
      context.addIssue({ code: 'custom', message: 'Backup links multiple expenses to one detected transaction.' });
    }
    for (const sourceTransactionId of sourceTransactionIds) {
      if (!candidateIds.has(sourceTransactionId)) {
        context.addIssue({ code: 'custom', message: 'An expense references a missing detected transaction.' });
      }
    }

    const merchantNames = backup.merchantCategoryRules.map((rule) =>
      rule.merchantNormalized.trim().toLowerCase(),
    );
    if (new Set(merchantNames).size !== merchantNames.length) {
      context.addIssue({ code: 'custom', message: 'Backup contains duplicate merchant rules.' });
    }
    for (const rule of backup.merchantCategoryRules) {
      if (!categoryIds.has(rule.categoryId)) {
        context.addIssue({ code: 'custom', message: 'A merchant rule references a missing category.' });
      }
    }

    const processedFingerprints = new Set(
      backup.processedNotificationFingerprints.map((fingerprint) => fingerprint.rawFingerprint),
    );
    if (processedFingerprints.size !== backup.processedNotificationFingerprints.length) {
      context.addIssue({ code: 'custom', message: 'Backup contains duplicate processed fingerprints.' });
    }
    for (const fingerprint of backup.processedNotificationFingerprints) {
      if (fingerprint.candidateId && !candidateIds.has(fingerprint.candidateId)) {
        context.addIssue({ code: 'custom', message: 'A fingerprint references a missing transaction candidate.' });
      }
    }
  });

const legacyEntrySchema = z
  .object(legacyEntryFields)
  .strict()
  .refine(hasValidEntryCategory, { message: 'Backup contains an invalid entry category.' });
const backupSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  exportedAt: timestampSchema,
  categories: z.array(categorySchema),
  entries: z.array(legacyEntrySchema),
  settings: settingsSchema,
}).strict();

export function parseBackupPayload(json: unknown): BackupPayload {
  const v2 = backupSchemaV2.safeParse(json);
  if (v2.success) return v2.data;

  const v1 = backupSchemaV1.safeParse(json);
  if (v1.success) {
    return backupSchemaV2.parse({
      ...v1.data,
      schemaVersion: 2,
      entries: v1.data.entries.map((entry) => ({ ...entry, sourceTransactionId: null })),
      transactionCandidates: [],
      merchantCategoryRules: [],
      processedNotificationFingerprints: [],
    });
  }
  throw new Error(
    v2.error.issues[0]?.message ??
      v1.error.issues[0]?.message ??
      'This is not a valid AmountTracker backup.',
  );
}

async function buildBackupPayload(db: SQLiteDatabase): Promise<BackupPayload> {
  const exportedAt = new Date().toISOString();
  const [
    categories,
    entries,
    settings,
    transactionCandidates,
    merchantCategoryRules,
    processedNotificationFingerprints,
  ] = await Promise.all([
    listCategories(db, true),
    listEntries(db),
    getSettings(db),
    listTransactionCandidates(db),
    listMerchantCategoryRules(db),
    listProcessedFingerprints(db),
  ]);

  return {
    schemaVersion: 2,
    exportedAt,
    categories,
    entries,
    settings: { ...settings, lastBackupAt: exportedAt },
    transactionCandidates,
    merchantCategoryRules,
    processedNotificationFingerprints,
  };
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

  const payload = await buildBackupPayload(db);
  const baseName = backupBaseName(payload.exportedAt);
  const fileUri = await StorageAccessFramework.createFileAsync(
    permission.directoryUri,
    baseName,
    'application/json',
  );
  await StorageAccessFramework.writeAsStringAsync(fileUri, JSON.stringify(payload, null, 2));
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

async function replaceFromBackup(db: SQLiteDatabase, payload: BackupPayload): Promise<void> {
  await db.withExclusiveTransactionAsync(async (transaction) => {
    await transaction.runAsync('DELETE FROM scheduled_reminders');
    await transaction.runAsync('DELETE FROM processed_notification_fingerprints');
    await transaction.runAsync('DELETE FROM merchant_category_rules');
    await transaction.runAsync('DELETE FROM transaction_candidates');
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
          (id, type, amount_paise, category_id, entry_date, note, source_transaction_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        entry.id,
        entry.type,
        entry.amountPaise,
        entry.categoryId,
        entry.entryDate,
        entry.note,
        entry.sourceTransactionId,
        entry.createdAt,
        entry.updatedAt,
      );
    }

    for (const candidate of payload.transactionCandidates) {
      await transaction.runAsync(
        `INSERT INTO transaction_candidates (
           id, amount_paise, currency, direction, transaction_status,
           merchant_raw, merchant_normalized, transaction_reference, account_hint,
           source_package, source_type, payment_method, occurred_at, detected_at,
           raw_fingerprint, canonical_fingerprint, notification_key, processing_state,
           duplicate_of, expense_entry_id, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
        candidate.id,
        candidate.amountPaise,
        candidate.currency,
        candidate.direction,
        candidate.status,
        candidate.merchantRaw,
        candidate.merchantNormalized,
        candidate.transactionReference,
        candidate.accountHint,
        candidate.sourcePackage,
        candidate.sourceType,
        candidate.paymentMethod,
        candidate.occurredAt,
        candidate.detectedAt,
        candidate.rawFingerprint,
        candidate.canonicalFingerprint,
        candidate.notificationKey,
        candidate.processingState,
        candidate.expenseEntryId,
        candidate.createdAt,
        candidate.updatedAt,
      );
    }

    for (const candidate of payload.transactionCandidates) {
      if (candidate.duplicateOf) {
        await transaction.runAsync(
          'UPDATE transaction_candidates SET duplicate_of = ? WHERE id = ?',
          candidate.duplicateOf,
          candidate.id,
        );
      }
    }

    for (const rule of payload.merchantCategoryRules) {
      await transaction.runAsync(
        `INSERT INTO merchant_category_rules (
           id, merchant_normalized, category_id, auto_add, created_by_user, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        rule.id,
        rule.merchantNormalized,
        rule.categoryId,
        rule.autoAdd ? 1 : 0,
        rule.createdByUser ? 1 : 0,
        rule.createdAt,
        rule.updatedAt,
      );
    }

    for (const fingerprint of payload.processedNotificationFingerprints) {
      await transaction.runAsync(
        `INSERT INTO processed_notification_fingerprints (
           raw_fingerprint, candidate_id, outcome, source_package, source_type,
           notification_key, posted_at, processed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        fingerprint.rawFingerprint,
        fingerprint.candidateId,
        fingerprint.outcome,
        fingerprint.sourcePackage,
        fingerprint.sourceType,
        fingerprint.notificationKey,
        fingerprint.postedAt,
        fingerprint.processedAt,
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

  const parsed = parseBackupPayload(json);

  await createSafetyBackup(db);
  await cancelAllTrackedReminders(db);
  try {
    await replaceFromBackup(db, parsed);
  } finally {
    await syncReminderSchedule(db).catch(() => undefined);
  }
  return true;
}
