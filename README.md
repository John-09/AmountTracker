# AmountTracker

AmountTracker is an Android-first, local-first personal expense tracker built with Expo and React Native. Credits, expenses, categories, settings, reminders, and backup metadata are stored in SQLite on the device. No account, backend, subscription, or internet connection is required for normal use.

## What is included

- Generic credit and categorized expense create, edit, and delete flows.
- Balance calculated from the ledger: all credits minus all expenses.
- Dashboard totals for today and a selected reporting period.
- Today, Monday–Sunday week, current month, previous month, and custom date filters.
- Category and daily spending charts, average daily spend, top category, and recent entries.
- Combined transaction ledger with date, type, category, and note filters.
- Editable categories with color, icon, ordering, archiving, and safe deletion rules.
- Android local reminders on days with no expense, including notification deep linking.
- Silent Android payment detection from supported payment, banking, and Messages notifications.
- A pending-review queue with explicit category confirmation, ignore handling, and merchant auto-add rules.
- Multi-source duplicate protection so one payment reported by an app, bank, and SMS notification creates at most one expense.
- Versioned JSON backup/restore with direct Android folder saving, optional sharing, and filtered CSV sharing.
- Light and dark themes, strict TypeScript, unit/component tests, and a Maestro smoke flow.

The current balance is deliberately not stored. Every screen derives it from ledger entries so edits and deletes cannot leave a stale balance.

## Technology

- Expo SDK 57, React Native, TypeScript, and Expo Router.
- `expo-sqlite` with WAL, foreign keys, forward-only migrations, and parameterized SQL.
- React Hook Form and Zod for entry validation.
- `react-native-svg` for small, dependency-light dashboard charts.
- `expo-notifications` for local Android notifications.
- Expo FileSystem, Sharing, and DocumentPicker for backup and export.
- A small Kotlin `NotificationListenerService`, durable native queue, and local Expo module bridge.
- Jest, jest-expo, React Native Testing Library, and Maestro.

## Run the project

Requirements: Node.js, pnpm, the Expo Go app for early UI/data testing, and an Android phone or emulator.

```bash
pnpm install
pnpm start
```

Scan the QR code with Expo Go while the computer and phone are on the same network. Press `a` in the terminal to open an Android emulator.

Most application behavior works in Expo Go. Automatic transaction detection does not: it uses a custom Android native service and requires a fresh native build. Build and install it locally with Android Studio or:

```bash
pnpm android:stable
```

The repository also contains the independently installable `Amount Tracker New` Android flavor. Its identity, permanent signing setup, release command, and mandatory dual-install checklist are documented in [`docs/amount-tracker-new-release.md`](docs/amount-tracker-new-release.md).

For an EAS development APK:

```bash
pnpm exec eas login
pnpm exec eas build --platform android --profile development
```

Install the returned APK, then start Metro for the development client:

```bash
pnpm start -- --dev-client
```

## Quality checks

```bash
pnpm check
```

This runs linting, strict TypeScript checking, and all Jest tests. To run one layer:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

The installed-app smoke flow is at `tests/maestro/smoke.yaml`. With Maestro installed and an Android build running:

```bash
maestro test tests/maestro/smoke.yaml
```

Use `tests/maestro/smoke-new-app.yaml` for `com.john.amounttracker.new`.

## Incremental learning path

Each stage ends with a small manual test. Commit your work after a stage passes so you always have a stable checkpoint.

### 1. Foundation and navigation

Start at `src/app/_layout.tsx`, then inspect `src/app/(tabs)/_layout.tsx`, `src/theme`, and `src/components/ui`. Run the app and visit Dashboard, Transactions, Settings, Add Expense, and Add Credit. Toggle the device theme and check keyboard and back behavior.

### 2. SQLite and credits

Read `src/db/schema.ts`, `src/db/migrations.ts`, and `src/db/repositories/entries.ts`. Add a ₹10,000 credit, restart the app, edit it to ₹12,000, and then delete it. The balance should follow every operation and survive the restart.

While developing, open Expo's developer menu and use the SQLite inspector to examine `amount-tracker.db` directly.

### 3. Categories and expenses

Read `src/db/seed.ts`, `src/features/entries/mutations.ts`, and the expense route. Add a ₹10,000 credit and ₹250 Food expense. Confirm ₹9,750, edit the expense to ₹300, move its date, and delete it.

### 4. Ledger and filters

Read `src/app/(tabs)/transactions.tsx` and the repository filter builder. Create entries across dates and categories. Combine type, category, note, and date filters. Confirm weeks begin on Monday and date endpoints are inclusive.

### 5. Dashboard

Read the dashboard repository and `src/app/(tabs)/index.tsx`. Compare cards and charts with a small data set calculated by hand. The top balance remains all-time while reporting cards follow the selected period.

### 6. Reminders

Use a development APK. Enable reminders and temporarily choose a time one or two minutes ahead. Verify that no expense produces a notification, a credit does not suppress it, an expense does suppress it, and deleting today's only expense restores it. Tapping a notification should open Add Expense.

The scheduler keeps a rolling 60-day window current whenever the app launches or returns to the foreground.

### 7. Backup and export

Choose **Save JSON backup to phone** in Settings, select Downloads or Documents in Android's folder picker, delete sample data, and restore the saved file. Compare categories, entries, settings, and balance. No login is required for local saving. Try an invalid JSON document and confirm current data is unchanged. Export CSV and open it in a spreadsheet application.

### 8. Private APK

Create an installable private preview APK:

```bash
pnpm exec eas build --platform android --profile preview
```

Install it on the physical phone and test with airplane mode enabled. Installing a newer APK with the same Android package preserves SQLite data; uninstalling the app or clearing its storage does not. Keep JSON backups outside the phone.

### 9. Automatic transaction detection

This feature requires the installed Android build; Expo Go cannot host its notification-listener service.

1. Open Settings → Automatic transaction detection → Grant notification access.
2. Enable **AmountTracker transaction detection** in Android's system screen and return to the app.
3. Make a successful payment from a supported app to a merchant that has no saved rule.
4. Open AmountTracker. The dashboard should show that one transaction needs review.
5. Choose a category and add it. Enable **Remember this merchant** only if future matching payments should be added automatically.
6. Verify one expense is created even when the payment app, bank app, and Messages app report the same payment.
7. Verify failed, pending, incoming-credit, refund, OTP, and promotional notifications create neither an expense nor a pending item.

The initial allowlist contains Google Pay, PhonePe, Paytm, BHIM, HDFC Bank, SBI, ICICI Bank, Axis Bank, Kotak Bank, Google Messages, and Samsung Messages. Parsing depends on notification wording and will intentionally miss unfamiliar formats instead of guessing. The detailed physical-device checklist is in `docs/notification-detection-test-matrix.md`.

## Project map

```text
src/
├── app/                 routes, screens, and navigation
├── components/          reusable UI, entry rows, and charts
├── db/                  schema, migrations, seed data, repositories
├── features/            business rules around ledger mutations
├── hooks/               reusable React hooks
├── services/            notifications, backup, and CSV/device APIs
├── theme/               colors, spacing, and theme selection
├── types/               shared domain interfaces
└── utils/               currency and local-date helpers
tests/
├── unit/                pure function tests
├── components/          rendered component tests
└── maestro/             installed Android flow
```

Screens coordinate presentation and navigation. Repositories own SQL, feature modules own business rules, and services isolate device APIs. This separation makes each layer easier to learn and test.

## Data and reminder notes

- Amounts are positive integer paise in SQLite, avoiding floating-point money errors.
- Dates are local `YYYY-MM-DD`; timestamps are UTC ISO strings.
- Expenses may create a negative balance and are never blocked.
- Credits never count as completing the daily expense reminder.
- Categories used by expenses can be archived but cannot be permanently deleted.
- Restore validates the complete backup before replacing data in one transaction and creates a safety file first.
- Notification permission may be disabled later in Android system settings; the app cannot override that choice.
- Notification access is separate from ordinary notification permission. It is always user-controlled in Android Settings and can be revoked at any time.
- AmountTracker does not request `READ_SMS` or `RECEIVE_SMS`; it sees a bank SMS only when a supported Messages app posts it as a notification.
- Raw notification text stays only in a bounded native queue until the app imports it. Canonical transaction metadata and fingerprints then remain local for review and duplicate protection.

## Release configuration

`eas.json` contains explicit stable-flavor commands so adding the second flavor does not make the existing EAS profiles ambiguous:

- `development`: internal development-client APK.
- `preview`: private standalone APK for personal installation.
- `production`: Play Store-style production build for future use.

The stable Android application ID remains `com.john.amounttracker`. The independently installed new application ID is `com.john.amounttracker.new`. Keep both unchanged to preserve their separate upgrade and data histories.

## MVP boundary and future ideas

This version is single-device, Android-first, local-only, INR-only, and intentionally has no authentication. Natural later additions include budgets, recurring templates, payment methods, multiple accounts and transfers, savings goals, receipt OCR, widgets, biometric locking, encrypted cloud backup/sync, bill reminders, unusual-spend insights, multiple currencies, and iOS release.
