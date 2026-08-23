# Notification transaction detection — architecture note

This note records the Phase 1 repository inspection required by `NotificationParseFeaturePlan.md`. It is intentionally limited to the new Android notification-detection feature.

## Existing application pieces to reuse

- Expo SDK 57 and React Native 0.86 with strict TypeScript.
- Expo Router routes under `src/app`; the dashboard is `src/app/(tabs)/index.tsx` and Settings is `src/app/(tabs)/settings.tsx`.
- The local ledger is `amount-tracker.db`, opened by `SQLiteProvider` in `src/app/_layout.tsx`.
- Forward schema setup lives in `src/db/migrations.ts`; SQLite uses WAL and foreign keys.
- Expenses are integer paise rows in `ledger_entries`; balance and dashboard values are derived rather than stored.
- Expense/category access is isolated in repositories. Reminder-aware ledger mutations live in `src/features/entries/mutations.ts`.
- `DataProvider` exposes the revision refresh used to update dashboard and ledger screens after mutations.
- Tests use Jest/jest-expo and React Native Testing Library. An installed-app Maestro smoke flow also exists.
- Android builds target/compile SDK 36 with minimum SDK 24. The generated `android/` folder is ignored and must remain reproducible through Expo Prebuild.

## Chosen boundary

Notification capture must continue while the React Native runtime is stopped. Kotlin therefore owns only these Android responsibilities:

1. `NotificationListenerService` receives posted notifications.
2. A strict package allowlist and OTP guard reject irrelevant/sensitive notifications before persistence.
3. The listener extracts bounded title/text fields and writes them on a single background executor to a small native SQLite queue.
4. A local Expo module reports notification-access status, opens Android's access settings, reads queued rows, and acknowledges successfully processed rows.

The native queue is deliberately separate from `amount-tracker.db`. Android's service can write it safely while the Expo SQLite connection and JavaScript runtime do not exist. It contains transient raw notifications only; rows are deleted after successful import. This avoids unsafe cross-runtime access to the main ledger database.

TypeScript owns all business decisions:

1. Parse and classify queued notifications conservatively.
2. Normalize merchants and transaction references.
3. Deduplicate before any expense creation.
4. Persist canonical candidates, processed fingerprints, and user-confirmed merchant rules in `amount-tracker.db`.
5. Auto-add only when an explicit `autoAdd` merchant rule exists.
6. Otherwise expose one pending review row, which the user can confirm or ignore.

## Main database changes

Schema version 2 adds:

- `transaction_candidates` — one canonical payment candidate and its processing state.
- `processed_notification_fingerprints` — minimal per-source/raw-fingerprint history for exact replay protection and source merging.
- `merchant_category_rules` — explicit user-created merchant/category mappings.
- `ledger_entries.source_transaction_id` plus a unique partial index — database-level at-most-one expense enforcement.

Canonical fingerprints are indexed but not globally unique because two real payments can have the same amount and merchant close together. Exact reference matches are strongest; differing non-empty references always remain separate. Cross-source fuzzy matching requires equal amount, close timestamps, distinct source packages, and an additional merchant/account/UPI signal.

## Privacy and permissions

- No `READ_SMS` or `RECEIVE_SMS` permission will be requested.
- The service uses only Android's `BIND_NOTIFICATION_LISTENER_SERVICE` declaration, which the system grants after the user explicitly enables Notification Access.
- OTP-like notifications are discarded natively and never queued.
- Full notification content is never written to application logs or the main database.
- Detection is silent; it does not post a new notification for each payment.

## Delivery order

Parser and deduplication tests run before the live listener is enabled in a build. Schema/domain, parsing, deduplication, native capture, review UI, and explicit rules are implemented. Physical-device source fixtures remain the final validation layer because third-party notification wording can vary by installed app version, account, language, and device.

## Import lifecycle and failure handling

- The native listener serializes queue writes and ignores exact native fingerprints through a unique constraint.
- App launch and every foreground transition drain at most five batches of 50 rows.
- A queued row is acknowledged only after the TypeScript processor finishes without throwing. Database failures leave it for a later retry.
- Main-database processing uses an exclusive transaction, unique raw fingerprints, a unique non-null transaction reference, and a unique non-null ledger source ID.
- The native queue keeps at most 500 rows, deletes successfully imported content, and never logs notification text.
- Revoked access, a missing native bridge, null notification fields, and malformed text degrade to disabled/rejected states instead of crashing the host app.
