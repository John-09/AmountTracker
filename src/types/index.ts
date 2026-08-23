export type EntryType = 'credit' | 'expense';

export type DatePreset = 'today' | 'week' | 'month' | 'previousMonth' | 'custom';

export interface LedgerEntry {
  id: string;
  type: EntryType;
  amountPaise: number;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  entryDate: string;
  note: string | null;
  sourceTransactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntryRow {
  id: string;
  type: EntryType;
  amount_paise: number;
  category_id: string | null;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  entry_date: string;
  note: string | null;
  source_transaction_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface EntryDraft {
  type: EntryType;
  amountPaise: number;
  categoryId: string | null;
  entryDate: string;
  note?: string | null;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
  isDefault: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryRow {
  id: string;
  name: string;
  icon: string;
  color: string;
  sort_order: number;
  is_default: number;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

export interface DateRange {
  startDate: string;
  endDate: string;
  label: string;
  preset: DatePreset;
}

export interface EntryFilters {
  dateRange?: Pick<DateRange, 'startDate' | 'endDate'>;
  type?: EntryType | 'all';
  categoryId?: string | null;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface BalanceSummary {
  totalCreditsPaise: number;
  totalExpensesPaise: number;
  balancePaise: number;
}

export interface CategoryBreakdown {
  categoryId: string;
  name: string;
  color: string;
  icon: string;
  totalPaise: number;
}

export interface DailySpending {
  date: string;
  totalPaise: number;
}

export interface PeriodSummary {
  creditsPaise: number;
  expensesPaise: number;
  netPaise: number;
  expenseCount: number;
  averageDailyPaise: number;
}

export interface DashboardSummary {
  balance: BalanceSummary;
  todayExpensesPaise: number;
  todayExpenseCount: number;
  pendingReviewCount: number;
  period: PeriodSummary;
  categoryBreakdown: CategoryBreakdown[];
  dailySpending: DailySpending[];
  recentEntries: LedgerEntry[];
}

export interface AppSettings {
  currency: 'INR';
  locale: 'en-IN';
  reminderEnabled: boolean;
  reminderHour: number;
  reminderMinute: number;
  reminderMessage: string;
  lastBackupAt: string | null;
}

export type ReminderSettings = Pick<
  AppSettings,
  'reminderEnabled' | 'reminderHour' | 'reminderMinute' | 'reminderMessage'
>;

export interface ScheduledReminder {
  localDate: string;
  notificationId: string;
  scheduledAt: string;
}

export type TransactionDirection = 'DEBIT' | 'CREDIT' | 'UNKNOWN';
export type TransactionStatus = 'SUCCESS' | 'FAILED' | 'PENDING' | 'UNKNOWN';
export type TransactionSourceType =
  | 'PAYMENT_APP'
  | 'BANK_APP'
  | 'SMS_NOTIFICATION'
  | 'UNKNOWN';
export type TransactionPaymentMethod = 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'UNKNOWN';
export type TransactionProcessingState =
  | 'PENDING_REVIEW'
  | 'AUTO_ADDED'
  | 'CONFIRMED'
  | 'IGNORED'
  | 'DUPLICATE'
  | 'REJECTED';

export interface RawNotification {
  queueId?: number;
  packageName: string;
  title?: string | null;
  text?: string | null;
  bigText?: string | null;
  postedAt: number;
  notificationKey?: string | null;
  receivedAt: number;
  rawFingerprint?: string;
}

export interface ParsedTransactionData {
  amountPaise: number;
  currency: 'INR';
  direction: TransactionDirection;
  status: TransactionStatus;
  merchantRaw: string | null;
  merchantNormalized: string | null;
  transactionReference: string | null;
  accountHint: string | null;
  sourcePackage: string;
  sourceType: TransactionSourceType;
  paymentMethod: TransactionPaymentMethod;
  occurredAt: number;
  detectedAt: number;
  rawFingerprint: string;
  canonicalFingerprint: string;
  notificationKey: string | null;
}

export interface TransactionCandidate extends ParsedTransactionData {
  id: string;
  processingState: TransactionProcessingState;
  duplicateOf: string | null;
  expenseEntryId: string | null;
  sourcePackages: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TransactionCandidateRow {
  id: string;
  amount_paise: number;
  currency: 'INR';
  direction: TransactionDirection;
  transaction_status: TransactionStatus;
  merchant_raw: string | null;
  merchant_normalized: string | null;
  transaction_reference: string | null;
  account_hint: string | null;
  source_package: string;
  source_type: TransactionSourceType;
  payment_method: TransactionPaymentMethod;
  occurred_at: number;
  detected_at: number;
  raw_fingerprint: string;
  canonical_fingerprint: string;
  notification_key: string | null;
  processing_state: TransactionProcessingState;
  duplicate_of: string | null;
  expense_entry_id: string | null;
  source_packages: string | null;
  created_at: string;
  updated_at: string;
}

export interface MerchantCategoryRule {
  id: string;
  merchantNormalized: string;
  categoryId: string;
  categoryName?: string;
  categoryColor?: string;
  categoryIcon?: string;
  categoryIsArchived?: boolean;
  autoAdd: boolean;
  createdByUser: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MerchantCategoryRuleRow {
  id: string;
  merchant_normalized: string;
  category_id: string;
  category_name?: string;
  category_color?: string;
  category_icon?: string;
  category_is_archived?: number;
  auto_add: number;
  created_by_user: number;
  created_at: string;
  updated_at: string;
}

export interface ProcessedNotificationFingerprint {
  rawFingerprint: string;
  candidateId: string | null;
  outcome: 'CANDIDATE' | 'DUPLICATE' | 'REJECTED' | 'UNSUPPORTED';
  sourcePackage: string;
  sourceType: TransactionSourceType;
  notificationKey: string | null;
  postedAt: number;
  processedAt: string;
}

export interface BackupPayload {
  schemaVersion: 2;
  exportedAt: string;
  categories: ExpenseCategory[];
  entries: LedgerEntry[];
  settings: AppSettings;
  transactionCandidates: TransactionCandidate[];
  merchantCategoryRules: MerchantCategoryRule[];
  processedNotificationFingerprints: ProcessedNotificationFingerprint[];
}
