import type {
  AppSettings,
  CategoryRow,
  ExpenseCategory,
  LedgerEntry,
  LedgerEntryRow,
  MerchantCategoryRule,
  MerchantCategoryRuleRow,
  TransactionCandidate,
  TransactionCandidateRow,
} from '@/types';

export function mapEntry(row: LedgerEntryRow): LedgerEntry {
  return {
    id: row.id,
    type: row.type,
    amountPaise: row.amount_paise,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    entryDate: row.entry_date,
    note: row.note,
    sourceTransactionId: row.source_transaction_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapTransactionCandidate(row: TransactionCandidateRow): TransactionCandidate {
  return {
    id: row.id,
    amountPaise: row.amount_paise,
    currency: row.currency,
    direction: row.direction,
    status: row.transaction_status,
    merchantRaw: row.merchant_raw,
    merchantNormalized: row.merchant_normalized,
    transactionReference: row.transaction_reference,
    accountHint: row.account_hint,
    sourcePackage: row.source_package,
    sourceType: row.source_type,
    paymentMethod: row.payment_method,
    occurredAt: row.occurred_at,
    detectedAt: row.detected_at,
    rawFingerprint: row.raw_fingerprint,
    canonicalFingerprint: row.canonical_fingerprint,
    notificationKey: row.notification_key,
    processingState: row.processing_state,
    duplicateOf: row.duplicate_of,
    expenseEntryId: row.expense_entry_id,
    sourcePackages: row.source_packages ? row.source_packages.split(',') : [row.source_package],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapMerchantCategoryRule(row: MerchantCategoryRuleRow): MerchantCategoryRule {
  return {
    id: row.id,
    merchantNormalized: row.merchant_normalized,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryColor: row.category_color,
    categoryIcon: row.category_icon,
    categoryIsArchived: row.category_is_archived === 1,
    autoAdd: row.auto_add === 1,
    createdByUser: row.created_by_user === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCategory(row: CategoryRow): ExpenseCategory {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    sortOrder: row.sort_order,
    isDefault: row.is_default === 1,
    isArchived: row.is_archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface AppSettingsRow {
  currency: 'INR';
  locale: 'en-IN';
  reminder_enabled: number;
  reminder_hour: number;
  reminder_minute: number;
  reminder_message: string;
  last_backup_at: string | null;
}

export function mapSettings(row: AppSettingsRow): AppSettings {
  return {
    currency: row.currency,
    locale: row.locale,
    reminderEnabled: row.reminder_enabled === 1,
    reminderHour: row.reminder_hour,
    reminderMinute: row.reminder_minute,
    reminderMessage: row.reminder_message,
    lastBackupAt: row.last_backup_at,
  };
}
