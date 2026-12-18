# AmountTracker

AmountTracker is an Android-first, local-first personal expense tracker built with Expo and React Native. Credits, expenses, categories, settings, reminders, and backup metadata are stored in SQLite on the device. No account, backend, subscription, or internet connection is required for normal use.

## What is included

- Generic credit and categorized expense create, edit, and delete flows.
- Balance calculated from the ledger: all credits minus all expenses.
- Dashboard totals for today and a selected reporting period.
- Today, Monday–Sunday week, current month, previous month, and custom date filters.
- Category and daily spending charts, average daily spend, top category, and recent entries.
- Combined transaction ledger with date, type, category, and note filters.
- A dedicated filter menu with date presets, custom dates, all dates, and archived categories.
- Date/category grouping, group subtotals, and a scrolling summary at the end of the list covering all matching entries, including unloaded pages.
- Editable categories with color, icon, ordering, archiving, and safe deletion rules.
- Android local reminders on days with no expense, including a test action and deep link.
- Versioned JSON backup/restore with direct Android folder saving, optional sharing, and filtered CSV sharing.
- Month navigation, collapsible date and category groups, swipe actions with undo, and transaction duplication.
- Quick expense templates and an optional monthly spending limit.
- Monthly and yearly reports, spending comparisons, a calendar, and category limits.
- Payment method tracking and dashboard section preferences.
- Biometric app lock, Android automatic JSON backups, and PDF statements.
- Light and dark themes, strict TypeScript, unit/component tests, and a Maestro smoke flow.

The current balance is deliberately not stored. Every screen derives it from ledger entries so edits and deletes cannot leave a stale balance.

## Technology

- Expo SDK 57, React Native, TypeScript, and Expo Router.
- `expo-sqlite` with WAL, foreign keys, forward-only migrations, and parameterized SQL.
- React Hook Form and Zod for entry validation.
- `react-native-svg` for small, dependency-light dashboard charts.
- `expo-notifications` for local Android notifications.
- Expo FileSystem, Sharing, and DocumentPicker for backup and export.
- Jest, jest-expo, React Native Testing Library, and Maestro.

## Run the project

Requirements: Node.js, pnpm, the Expo Go app for early UI/data testing, and an Android phone or emulator.

```bash
pnpm install
pnpm start
```

Scan the QR code with Expo Go while the computer and phone are on the same network. Press `a` in the terminal to open an Android emulator.

Most application behavior works in Expo Go. For reliable notification and installed-app testing, use a development APK because native notification behavior is limited by the Expo Go container:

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

Run the test suite with Node.js 24. The transaction report tests execute against
Node's SQLite engine to check combined filters, subtotals, and pagination totals.

In Transactions, use **Filters** to choose dates, type, and category, then tap
**Apply filters**. Closing the menu discards draft changes. **By date** groups
entries by day; **By category** shows a complete category summary above grouped
details and keeps credits in their own group. Each group has a subtotal. The summary
at the end of the list scrolls with the transactions and totals every matching
entry, even when only the first 50 are loaded. Expenses, credits, and net change
are labeled separately. The CSV action exports the same filtered entries.

Use the month arrows to move between calendar months. Tap a date or category
heading to collapse its rows and keep the subtotal visible. Swipe left on a
transaction to edit, duplicate, or delete it. **Undo** is available for ten
seconds after a swipe deletion. A duplicate opens as an editable draft dated today.

Open an expense and choose **Save as template** to reuse its amount, category,
and note. Select it under **Quick templates** the next time you add an expense.
On Overview, tap the eye to mask the balance card for the current app session.
Set a monthly limit under **Monthly budget** to see spending and the amount left
for the current calendar month. JSON backups include templates and the budget.
The current app can still restore older backups.

Open **Reports** to compare monthly or yearly spending, see category and
payment totals, or tap **Calendar view** and select a day to open its entries.
The current period is compared through the same calendar cutoff in the prior
period. Set a category budget in the monthly report to track that category
against a repeating monthly limit.

Choose a payment method when adding or editing a transaction. The method is
available in **Filters** and in CSV and PDF exports. Use **Customize dashboard**
in Settings to show or hide the category chart, daily chart, or recent activity.
JSON backups retain these preferences, budgets, payment methods, and templates.

Upgrading from the version with accounts and planning keeps all recorded
expenses and credits, including entries previously created by schedules.
Retired records are archived locally during upgrade. Older JSON backups still
restore the active ledger and settings.

Enable **Biometric lock** in Settings after enrolling a fingerprint or face on
your device. The app requires authentication at launch and after 30 seconds
away. In **Automatic backups**, select an Android folder to save JSON daily when
Android schedules the background work or when you next open the app. Backup
files include the financial records. Choose the folder and lock settings
individually on each phone. Reports can export CSV or a shareable PDF for the
selected period.

The installed-app smoke flow is at `tests/maestro/smoke.yaml`. With Maestro installed and an Android build running:

```bash
maestro test tests/maestro/smoke.yaml
```

To verify Android's real left- and right-edge Back gestures, boot an emulator
with gesture navigation enabled, install a current APK, and run:

```bash
python3 tests/android/back-navigation.py
```

Use `--serial emulator-5556` when multiple devices are connected. The check follows
tab history in both directions, dismisses keyboards and entry forms, and verifies
Back after reopening the app. It does not clear or modify ledger data.

Keep `android.predictiveBackGestureEnabled` disabled while using the standard
Expo Router Stack. A change to this native setting requires Expo Prebuild and
installing a rebuilt APK; reloading JavaScript alone cannot apply it.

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

## Release configuration

`eas.json` contains:

- `development`: internal development-client APK.
- `preview`: private standalone APK for personal installation.
- `production`: Play Store-style production build for future use.

The Android application ID is `com.john.amounttracker`. Keep it unchanged to preserve upgrade compatibility.

## MVP boundary and future ideas

AmountTracker is single-device, Android-first, local-only, and INR-only.
