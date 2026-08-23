export const DATABASE_NAME = 'amount-tracker.db';
export const DATABASE_VERSION = 2;

export const INITIAL_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY NOT NULL,
    applied_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    icon TEXT NOT NULL,
    color TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ledger_entries (
    id TEXT PRIMARY KEY NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('credit', 'expense')),
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    category_id TEXT,
    entry_date TEXT NOT NULL CHECK (length(entry_date) = 10),
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
    CHECK (
      (type = 'expense' AND category_id IS NOT NULL) OR
      (type = 'credit' AND category_id IS NULL)
    )
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    locale TEXT NOT NULL DEFAULT 'en-IN' CHECK (locale = 'en-IN'),
    reminder_enabled INTEGER NOT NULL DEFAULT 0 CHECK (reminder_enabled IN (0, 1)),
    reminder_hour INTEGER NOT NULL DEFAULT 21 CHECK (reminder_hour BETWEEN 0 AND 23),
    reminder_minute INTEGER NOT NULL DEFAULT 0 CHECK (reminder_minute BETWEEN 0 AND 59),
    reminder_message TEXT NOT NULL DEFAULT 'Add expense for today.',
    last_backup_at TEXT
  );

  CREATE TABLE IF NOT EXISTS scheduled_reminders (
    local_date TEXT PRIMARY KEY NOT NULL,
    notification_id TEXT NOT NULL,
    scheduled_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_ledger_entry_date
    ON ledger_entries(entry_date DESC, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_ledger_type_date
    ON ledger_entries(type, entry_date DESC);
  CREATE INDEX IF NOT EXISTS idx_ledger_category_date
    ON ledger_entries(category_id, entry_date DESC);
  CREATE INDEX IF NOT EXISTS idx_categories_active_sort
    ON categories(is_archived, sort_order, name);
`;

export const NOTIFICATION_DETECTION_MIGRATION_SQL = `
  ALTER TABLE ledger_entries ADD COLUMN source_transaction_id TEXT;

  CREATE TABLE transaction_candidates (
    id TEXT PRIMARY KEY NOT NULL,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT', 'UNKNOWN')),
    transaction_status TEXT NOT NULL CHECK (transaction_status IN ('SUCCESS', 'FAILED', 'PENDING', 'UNKNOWN')),
    merchant_raw TEXT,
    merchant_normalized TEXT,
    transaction_reference TEXT,
    account_hint TEXT,
    source_package TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('PAYMENT_APP', 'BANK_APP', 'SMS_NOTIFICATION', 'UNKNOWN')),
    payment_method TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (payment_method IN ('UPI', 'CARD', 'BANK_TRANSFER', 'UNKNOWN')),
    occurred_at INTEGER NOT NULL,
    detected_at INTEGER NOT NULL,
    raw_fingerprint TEXT NOT NULL UNIQUE,
    canonical_fingerprint TEXT NOT NULL,
    notification_key TEXT,
    processing_state TEXT NOT NULL CHECK (
      processing_state IN ('PENDING_REVIEW', 'AUTO_ADDED', 'CONFIRMED', 'IGNORED', 'DUPLICATE', 'REJECTED')
    ),
    duplicate_of TEXT,
    expense_entry_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (duplicate_of) REFERENCES transaction_candidates(id) ON DELETE SET NULL,
    FOREIGN KEY (expense_entry_id) REFERENCES ledger_entries(id) ON DELETE SET NULL
  );

  CREATE TABLE processed_notification_fingerprints (
    raw_fingerprint TEXT PRIMARY KEY NOT NULL,
    candidate_id TEXT,
    outcome TEXT NOT NULL CHECK (outcome IN ('CANDIDATE', 'DUPLICATE', 'REJECTED', 'UNSUPPORTED')),
    source_package TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('PAYMENT_APP', 'BANK_APP', 'SMS_NOTIFICATION', 'UNKNOWN')),
    notification_key TEXT,
    posted_at INTEGER NOT NULL,
    processed_at TEXT NOT NULL,
    FOREIGN KEY (candidate_id) REFERENCES transaction_candidates(id) ON DELETE SET NULL
  );

  CREATE TABLE merchant_category_rules (
    id TEXT PRIMARY KEY NOT NULL,
    merchant_normalized TEXT NOT NULL COLLATE NOCASE UNIQUE,
    category_id TEXT NOT NULL,
    auto_add INTEGER NOT NULL DEFAULT 0 CHECK (auto_add IN (0, 1)),
    created_by_user INTEGER NOT NULL DEFAULT 1 CHECK (created_by_user IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
  );

  CREATE UNIQUE INDEX idx_ledger_source_transaction_unique
    ON ledger_entries(source_transaction_id)
    WHERE source_transaction_id IS NOT NULL;
  CREATE UNIQUE INDEX idx_candidate_reference_unique
    ON transaction_candidates(transaction_reference)
    WHERE transaction_reference IS NOT NULL;
  CREATE INDEX idx_candidate_state_occurred
    ON transaction_candidates(processing_state, occurred_at DESC);
  CREATE INDEX idx_candidate_amount_time
    ON transaction_candidates(amount_paise, occurred_at DESC);
  CREATE INDEX idx_candidate_canonical
    ON transaction_candidates(canonical_fingerprint);
  CREATE INDEX idx_processed_notification_key
    ON processed_notification_fingerprints(source_package, notification_key)
    WHERE notification_key IS NOT NULL;
`;
