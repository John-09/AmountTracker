export const DATABASE_NAME = 'amount-tracker.db';
export const DATABASE_VERSION = 5;
export const LEGACY_DEFAULT_ACCOUNT_ID = 'main-account';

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

export const PLANNING_SCHEMA_SQL = `
  ALTER TABLE app_settings ADD COLUMN monthly_budget_paise INTEGER
    CHECK (monthly_budget_paise IS NULL OR monthly_budget_paise > 0);

  CREATE TABLE expense_templates (
    id TEXT PRIMARY KEY NOT NULL,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    note TEXT NOT NULL
  );

  CREATE UNIQUE INDEX idx_expense_template_details
    ON expense_templates(category_id, amount_paise, note);
`;

const PAYMENT_METHOD_CHECK = "CHECK (payment_method IN ('cash', 'upi', 'creditCard', 'debitCard', 'bankTransfer'))";

export const REPORTING_SCHEMA_SQL = `
  ALTER TABLE ledger_entries ADD COLUMN payment_method TEXT ${PAYMENT_METHOD_CHECK};
  ALTER TABLE expense_templates ADD COLUMN payment_method TEXT ${PAYMENT_METHOD_CHECK};
  ALTER TABLE app_settings ADD COLUMN dashboard_sections INTEGER NOT NULL DEFAULT 7
    CHECK (dashboard_sections BETWEEN 0 AND 7);

  CREATE TABLE category_budgets (
    category_id TEXT PRIMARY KEY NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0)
  );

  CREATE TABLE recurring_expenses (
    id TEXT PRIMARY KEY NOT NULL,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    note TEXT,
    payment_method TEXT ${PAYMENT_METHOD_CHECK},
    interval TEXT NOT NULL CHECK (interval IN ('weekly', 'monthly', 'yearly')),
    anchor_day INTEGER NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
    next_date TEXT NOT NULL CHECK (length(next_date) = 10),
    paused INTEGER NOT NULL DEFAULT 0 CHECK (paused IN (0, 1))
  );
`;

export const MONEY_SCHEMA_SQL = `
  CREATE TABLE money_accounts (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('bank', 'cash', 'wallet', 'creditCard', 'other'))
  );
  INSERT INTO money_accounts (id, name, kind) VALUES ('${LEGACY_DEFAULT_ACCOUNT_ID}', 'Main account', 'other');

  ALTER TABLE ledger_entries ADD COLUMN account_id TEXT REFERENCES money_accounts(id) ON DELETE RESTRICT;
  ALTER TABLE expense_templates ADD COLUMN account_id TEXT REFERENCES money_accounts(id) ON DELETE RESTRICT;
  ALTER TABLE recurring_expenses ADD COLUMN account_id TEXT REFERENCES money_accounts(id) ON DELETE RESTRICT;
  UPDATE ledger_entries SET account_id = '${LEGACY_DEFAULT_ACCOUNT_ID}';
  UPDATE expense_templates SET account_id = '${LEGACY_DEFAULT_ACCOUNT_ID}';
  UPDATE recurring_expenses SET account_id = '${LEGACY_DEFAULT_ACCOUNT_ID}';
  CREATE INDEX idx_ledger_account_date ON ledger_entries(account_id, entry_date);

  CREATE TABLE account_transfers (
    id TEXT PRIMARY KEY NOT NULL,
    from_account_id TEXT NOT NULL REFERENCES money_accounts(id) ON DELETE RESTRICT,
    to_account_id TEXT NOT NULL REFERENCES money_accounts(id) ON DELETE RESTRICT,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    entry_date TEXT NOT NULL CHECK (length(entry_date) = 10),
    note TEXT,
    created_at TEXT NOT NULL,
    CHECK (from_account_id <> to_account_id)
  );
  CREATE INDEX idx_transfers_date ON account_transfers(entry_date DESC, created_at DESC);

  CREATE TABLE savings_goals (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    target_paise INTEGER NOT NULL CHECK (target_paise > 0),
    saved_paise INTEGER NOT NULL DEFAULT 0 CHECK (saved_paise >= 0)
  );

  CREATE TABLE expense_shares (
    id TEXT PRIMARY KEY NOT NULL,
    person TEXT NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('owedToYou', 'youOwe')),
    expense_id TEXT REFERENCES ledger_entries(id) ON DELETE RESTRICT,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    settled_paise INTEGER NOT NULL DEFAULT 0 CHECK (settled_paise BETWEEN 0 AND amount_paise),
    note TEXT,
    created_at TEXT NOT NULL,
    CHECK (expense_id IS NULL OR direction = 'owedToYou')
  );
  CREATE INDEX idx_shares_expense ON expense_shares(expense_id);
  CREATE TRIGGER validate_linked_share BEFORE INSERT ON expense_shares
  WHEN NEW.expense_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ledger_entries entry WHERE entry.id = NEW.expense_id AND entry.type = 'expense'
      AND entry.amount_paise >= NEW.amount_paise + (
        SELECT COALESCE(SUM(amount_paise), 0) FROM expense_shares WHERE expense_id = NEW.expense_id
      )
  )
  BEGIN
    SELECT RAISE(ABORT, 'The shares exceed the original expense amount.');
  END;
  CREATE TRIGGER protect_linked_expense BEFORE UPDATE OF amount_paise, type ON ledger_entries
  WHEN EXISTS (SELECT 1 FROM expense_shares WHERE expense_id = OLD.id)
    AND (NEW.type <> 'expense' OR NEW.amount_paise < (
      SELECT SUM(amount_paise) FROM expense_shares WHERE expense_id = OLD.id
    ))
  BEGIN
    SELECT RAISE(ABORT, 'Review the linked shares before reducing this expense.');
  END;

  CREATE TABLE device_preferences (
    id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    app_lock INTEGER NOT NULL DEFAULT 0 CHECK (app_lock IN (0, 1)),
    backup_folder TEXT,
    backup_day TEXT,
    backup_completed_at TEXT,
    backup_claim TEXT,
    backup_error TEXT
  );
  INSERT INTO device_preferences (id) VALUES (1);
`;

export const RETIRE_PLANNING_SCHEMA_SQL = `
  DROP TRIGGER validate_linked_share;
  DROP TRIGGER protect_linked_expense;
  DROP TABLE expense_shares;
  DROP TABLE savings_goals;
  DROP TABLE recurring_expenses;
  DROP TABLE account_transfers;
  DROP INDEX idx_ledger_account_date;
  ALTER TABLE ledger_entries DROP COLUMN account_id;
  ALTER TABLE expense_templates DROP COLUMN account_id;
  DROP TABLE money_accounts;
`;
