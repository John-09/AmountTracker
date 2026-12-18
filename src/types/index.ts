export type EntryType = 'credit' | 'expense';

export const PAYMENT_METHODS = ['cash', 'upi', 'creditCard', 'debitCard', 'bankTransfer'] as const;
export type PaymentMethod = typeof PAYMENT_METHODS[number];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash', upi: 'UPI', creditCard: 'Credit card', debitCard: 'Debit card', bankTransfer: 'Bank transfer',
};

export const DASHBOARD_SECTIONS = ['category', 'daily', 'recent'] as const;
export type DashboardSection = typeof DASHBOARD_SECTIONS[number];

export type DatePreset = 'today' | 'week' | 'month' | 'previousMonth' | 'custom';

export interface LedgerEntry {
  id: string;
  type: EntryType;
  amountPaise: number;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  paymentMethod?: PaymentMethod | null;
  entryDate: string;
  note: string | null;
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
  payment_method: PaymentMethod | null;
  entry_date: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface EntryDraft {
  type: EntryType;
  amountPaise: number;
  categoryId: string | null;
  entryDate: string;
  note?: string | null;
  paymentMethod?: PaymentMethod | null;
}

export interface ExpenseTemplate {
  id: string;
  categoryId: string;
  amountPaise: number;
  note: string;
  paymentMethod?: PaymentMethod | null;
}

export interface CategoryBudget {
  categoryId: string;
  amountPaise: number;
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
  paymentMethod?: PaymentMethod | 'unspecified' | null;
  search?: string;
  limit?: number;
  offset?: number;
}

export type EntryGrouping = 'date' | 'category';

export interface EntryTotals {
  count: number;
  expensesPaise: number;
  creditsPaise: number;
  netPaise: number;
}

export interface EntryGroupTotal extends EntryTotals {
  key: string;
  title: string;
  color: string | null;
}

export interface EntryReport {
  entries: LedgerEntry[];
  totals: EntryTotals;
  groups: EntryGroupTotal[];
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

export interface BackupPayload {
  schemaVersion: 5;
  exportedAt: string;
  categories: ExpenseCategory[];
  entries: LedgerEntry[];
  settings: AppSettings;
  monthlyBudgetPaise: number | null;
  expenseTemplates: ExpenseTemplate[];
  categoryBudgets: CategoryBudget[];
  dashboardSections: DashboardSection[];
}
