# Notification-Based Transaction Detection — Implementation Plan

## 1. Objective

Add a new feature to the existing expense application that automatically detects payment/debit transactions from Android notifications and converts them into expense records or pending review items.

This plan is **only for the new notification-based transaction detection feature**. Do not redesign or replace existing expense-tracker functionality unless required for integration.

The feature must:

- Detect relevant financial transaction notifications.
- Support notifications from UPI/payment apps, banking apps, and SMS-app notifications that contain bank transaction messages.
- **Not read the SMS inbox directly** and **not request `READ_SMS`**.
- Automatically add a transaction only when the category mapping is already confirmed by the user.
- Keep unknown/unconfirmed transactions in a pending review queue.
- Avoid creating duplicate expenses when the same payment is reported by multiple sources.
- Avoid disturbing the user with a new notification for every detected transaction.
- Show pending items when the user opens the expense app.
- Allow the user to categorize, confirm, or ignore pending items.
- Be safe against malformed, duplicated, delayed, retried, or irrelevant notifications.

---

# 2. Product Behaviour

## 2.1 High-Level Flow

```text
User makes a payment
        ↓
Android receives one or more notifications
        ↓
NotificationListenerService receives notification event
        ↓
Filter only supported/relevant financial notifications
        ↓
Parse candidate transaction
        ↓
Validate transaction
        ↓
Run duplicate detection
        ↓
Duplicate?
   ↙          ↘
 YES          NO
  ↓            ↓
Ignore/merge   Normalize merchant
               ↓
        Confirmed merchant/category rule?
             ↙             ↘
           YES              NO
            ↓                ↓
    Auto-add expense     Save as PENDING
                             ↓
                     User opens app
                             ↓
                   Review / Categorize / Ignore
```

---

# 3. Important Scope Decisions

## 3.1 Android Only for This Feature

Implement this feature for Android first because Android supports notification access through `NotificationListenerService`.

Do not attempt to implement equivalent iOS background notification reading because iOS does not expose the same capability.

The existing React Native application should remain cross-platform where possible, but this feature may contain an Android-native module written in Kotlin.

## 3.2 No Direct SMS Reading

Do **not** request or use:

```text
READ_SMS
RECEIVE_SMS
```

Do not inspect the SMS database/inbox.

If the user's SMS application displays a bank debit message as a normal Android notification, the notification listener may inspect that notification just like other notifications.

Example:

```text
Google Pay notification:
Paid ₹450 to Swiggy

Messages notification:
HDFC Bank: Rs.450 debited from account XXXX1234 via UPI...
```

These may represent the same transaction and **must not create two expenses**.

## 3.3 No Notification Spam

The expense tracker must not send a new user-visible notification every time it detects a transaction.

Detection should happen silently.

Unknown transactions should be stored as pending and shown inside the app.

Suggested dashboard indicator:

```text
3 transactions need review
```

A future feature may optionally add a daily summary reminder, but that is out of scope unless already present in the application.

---

# 4. Transaction States

Recommended states:

```text
DETECTED
PENDING_REVIEW
AUTO_ADDED
CONFIRMED
IGNORED
DUPLICATE
REJECTED
```

Meaning:

- `DETECTED` — raw notification has been parsed into a transaction candidate.
- `PENDING_REVIEW` — valid expense candidate but category is not confirmed.
- `AUTO_ADDED` — expense added automatically using a confirmed merchant/category rule.
- `CONFIRMED` — user manually reviewed and added the transaction.
- `IGNORED` — user explicitly chose not to add it.
- `DUPLICATE` — candidate matches an already processed transaction.
- `REJECTED` — notification was parsed but identified as non-expense, failed, malformed, promotional, etc.

If the existing data model already has equivalent states, reuse them instead of creating conflicting concepts.

---

# 5. Suggested Data Models

Adapt naming to the existing project architecture.

## 5.1 RawNotification

```ts
type RawNotification = {
  id: string;
  packageName: string;
  title?: string;
  text?: string;
  bigText?: string;
  postedAt: number;
  notificationKey?: string;
  receivedAt: number;
};
```

Do not persist unnecessary notification content forever.

Persist only the minimum data required for parsing, debugging, deduplication, and transaction creation.

## 5.2 TransactionCandidate

```ts
type TransactionCandidate = {
  id: string;
  amountPaise: number;
  currency: "INR";
  direction: "DEBIT" | "CREDIT" | "UNKNOWN";
  status: "SUCCESS" | "FAILED" | "PENDING" | "UNKNOWN";
  merchantRaw?: string;
  merchantNormalized?: string;
  transactionReference?: string;
  accountHint?: string;
  sourcePackage: string;
  sourceType:
    | "PAYMENT_APP"
    | "BANK_APP"
    | "SMS_NOTIFICATION"
    | "UNKNOWN";
  occurredAt: number;
  detectedAt: number;
  rawFingerprint: string;
  canonicalFingerprint: string;
  processingState:
    | "PENDING_REVIEW"
    | "AUTO_ADDED"
    | "CONFIRMED"
    | "IGNORED"
    | "DUPLICATE"
    | "REJECTED";
  duplicateOf?: string;
};
```

## 5.3 MerchantCategoryRule

```ts
type MerchantCategoryRule = {
  id: string;
  merchantNormalized: string;
  categoryId: string;
  autoAdd: boolean;
  createdByUser: boolean;
  createdAt: number;
  updatedAt: number;
};
```

Only a **user-confirmed rule** should trigger automatic categorization.

Do not automatically learn and enable rules without explicit user confirmation in this version.

---

# 6. Android Notification Listener

Create an Android native service using:

```text
android.service.notification.NotificationListenerService
```

Responsibilities:

1. Receive posted notification events.
2. Ignore unsupported/system notifications early.
3. Extract notification fields safely.
4. Forward a small normalized notification payload into the transaction-processing layer.
5. Never create expense records directly inside the Android listener.
6. Never perform expensive business logic on the main thread.
7. Handle service restarts and reconnection safely.

Suggested separation:

```text
NotificationListenerService
        ↓
NotificationExtractor
        ↓
TransactionNotificationProcessor
        ↓
Parser Registry
        ↓
Deduplication Engine
        ↓
Transaction Repository
        ↓
Expense Integration
```

Keep Android platform code thin. Business rules should live outside the listener wherever possible so they can be unit tested.

---

# 7. Notification Access UX

The app must detect whether Notification Access is enabled.

If disabled:

- Explain clearly why it is needed.
- Provide a button to open Android Notification Access settings.
- Do not repeatedly nag the user.
- Continue allowing the rest of the expense app to function normally.

Suggested message:

```text
Automatic transaction detection is off.

Allow notification access so this app can detect payment confirmations from supported payment and banking apps.

The app does not read your SMS inbox.
```

Do not claim that all transactions will always be detected.

---

# 8. Source Filtering

Do not attempt to parse every notification as a transaction.

Maintain a source allowlist/configuration for known financial apps.

Examples may include Google Pay, PhonePe, Paytm, BHIM, banking apps, and the default SMS app / Google Messages.

Do not hardcode only display names. Use Android package names internally.

The parser architecture must support adding/removing package-specific parsers later.

Recommended structure:

```text
ParserRegistry
    ├── GooglePayParser
    ├── PhonePeParser
    ├── PaytmParser
    ├── BankNotificationParser
    ├── SmsBankMessageParser
    └── GenericFinancialParser
```

A generic parser should be conservative. Package-specific parsers may be more precise.

---

# 9. Transaction Parsing

Extract, when available:

```text
amount
currency
merchant/person
transaction type
success/failure/pending
transaction/reference ID
bank/account hint
timestamp
payment method
```

## 9.1 Amount Formats

Support common Indian formats:

```text
₹450
₹ 450
Rs 450
Rs. 450
INR 450
₹1,250
₹1,250.50
Rs.1,00,000
```

Normalize money into integer paise when possible.

Example:

```text
₹450.00 → 45000 paise
```

Avoid binary floating-point storage for money.

## 9.2 Debit Detection

Possible debit/payment indicators:

```text
paid
sent
debited
spent
purchase
payment successful
transferred to
UPI payment
```

Use parser-specific logic.

A transaction should only become an expense candidate when there is sufficient evidence that it is a successful debit/payment.

## 9.3 Reject Non-Expense Events

Explicitly reject or separately classify:

```text
payment failed
transaction failed
payment pending
OTP
UPI request received
collect request
payment reminder
promotional notification
cashback earned
reward points
bank balance alerts without debit
login alerts
UPI PIN warning
credit card bill reminder
money received
amount credited
refund received
refund initiated
```

Credits/refunds should not automatically become expenses.

---

# 10. Merchant Normalization

Normalize merchant names before matching category rules or deduplicating.

Examples:

```text
"SWIGGY LIMITED" → "swiggy"
"Swiggy" → "swiggy"
"SWIGGY*ORDER123" → "swiggy"
"Uber India Systems Pvt Ltd" → "uber"
"UBER" → "uber"
```

Normalization may include:

- lowercase/casefold
- trimming spaces
- collapsing repeated whitespace
- removing common payment prefixes/suffixes
- stripping reference numbers
- stripping terminal IDs/order IDs when safe
- removing punctuation where appropriate
- alias mapping

Do not over-normalize person-to-person transfers.

---

# 11. Duplicate Detection — Critical Requirement

Duplicate handling is mandatory.

The same real payment may generate multiple notifications:

```text
PhonePe → "Paid ₹500 to ABC Store"
HDFC app → "₹500 debited from account XXXX1234 via UPI"
Google Messages → bank SMS notification saying the same thing
```

Only **one** expense must be created.

Use multiple levels of deduplication.

---

# 12. Deduplication Strategy

## 12.1 Level 1 — Exact Notification Duplicate

Sometimes Android or an app may repost the exact same notification.

Create a `rawFingerprint` from stable normalized values such as:

```text
packageName
normalizedTitle
normalizedText
posted timestamp bucket
notification key if suitable
```

Example:

```text
SHA256(packageName + normalizedTitle + normalizedText + timestampBucket)
```

If the same raw fingerprint was already processed, ignore it.

Do not rely only on Android notification ID because apps may reuse IDs.

## 12.2 Level 2 — Transaction Reference Match

If both notifications expose the same UPI transaction ID/reference ID/RRN, consider them the same transaction.

This is the strongest duplicate signal.

Normalize reference identifiers before comparison.

## 12.3 Level 3 — Canonical Transaction Fingerprint

When no reference ID is available, compute a canonical fingerprint using fields such as:

```text
direction
amountPaise
normalized merchant
account hint if available
time bucket
```

Do **not** rely only on amount.

Two legitimate ₹100 payments can happen close together.

## 12.4 Level 4 — Cross-Source Fuzzy Duplicate Matching

Required for cases where one source has merchant detail and another does not.

Example:

```text
PhonePe:
Paid ₹500 to ABC STORE

Bank SMS:
Rs.500 debited from A/c XX1234 via UPI
```

Potential duplicate signals:

```text
same amount
same direction
timestamps close together
different source packages
same account hint
same transaction reference
merchant similarity
UPI keyword presence
```

Start with a conservative high-confidence window:

```text
±2 minutes
```

Optionally allow up to ±5 minutes only when additional strong signals exist.

Do not blindly deduplicate transactions based on amount + broad time window.

---

# 13. Source Priority and Merging

When duplicate candidates are discovered, merge useful information instead of simply discarding the second one.

Example:

```text
PhonePe candidate:
amount = ₹500
merchant = ABC Store
reference = missing

Bank candidate:
amount = ₹500
merchant = missing
reference = 123456789012
account = XX1234
```

Merged transaction:

```text
amount = ₹500
merchant = ABC Store
reference = 123456789012
account = XX1234
sources = [PhonePe, Bank]
```

Recommended field behaviour:

- Transaction/reference ID: keep a valid reference if any source provides one.
- Merchant: payment app may provide better merchant detail.
- Account hint: bank notification may provide better account detail.
- Timestamp: prefer a trustworthy parsed transaction time; otherwise earliest reliable detection time.
- Amount: values must agree before automatic merging.

If duplicate candidates disagree on amount, do not merge automatically.

---

# 14. Preventing Duplicate Expense Creation

Deduplication must happen **before** expense creation.

Additionally enforce idempotency at the database/repository level.

Recommended safeguards:

1. Unique canonical transaction ID/fingerprint.
2. Atomic insert / transaction.
3. Expense record stores `sourceTransactionId`.
4. Unique constraint on `sourceTransactionId` where possible.
5. Re-processing the same notification must be safe.

Pseudo-flow:

```text
candidate
   ↓
begin transaction
   ↓
find canonical match
   ↓
exists?
 ├── yes → merge/update existing candidate
 └── no  → insert candidate
                  ↓
         merchant rule exists?
             ├── yes → create expense IF sourceTransactionId not used
             └── no  → pending review
   ↓
commit
```

The entire operation must be idempotent.

---

# 15. Important Duplicate Edge Cases

## 15.1 Same Amount, Different Transactions

Example:

```text
10:01 — ₹100 tea
10:02 — ₹100 parking
```

They must not be collapsed into one transaction just because the amount is identical.

Rule:

```text
If both candidates have non-empty transaction references
and references differ:
    treat as separate transactions.

If both candidates have confidently parsed merchants
and merchants differ:
    treat as separate transactions unless a stronger matching signal exists.
```

## 15.2 Same Merchant, Same Amount, Real Repeated Purchase

Example:

```text
10:30 — ₹100 to Cafe, ref=A
10:34 — ₹100 to Cafe, ref=B
```

Expected: 2 transactions.

## 15.3 Ignored Transaction Appears Again

If a user ignores a transaction and the bank/SMS notification arrives later for the same payment, it must remain ignored and must not reappear.

---

# 16. Category Rules

## 16.1 Unknown Merchant

Example:

```text
₹875 paid to ABC MART
```

No existing confirmed rule:

```text
→ PENDING_REVIEW
```

Do not create the expense automatically.

## 16.2 User Review

Pending-review UI should allow:

```text
Amount: ₹875
Merchant: ABC MART
Date/time
Source

Category:
[Food]
[Shopping]
[Transport]
[Medical]
[...]

[Add]
[Ignore]
```

When category is chosen, optionally offer:

```text
Always categorize ABC MART as Shopping
```

## 16.3 Confirmed Merchant

If:

```text
ABC MART → Shopping
autoAdd = true
```

then future matching successful debit transactions can immediately create the expense without pending review.

---

# 17. Ignore Behaviour

When the user ignores a transaction:

```text
processingState = IGNORED
```

Do not delete the canonical record immediately if retaining a lightweight record helps prevent future duplicate resurfacing.

If the same transaction appears later from another source, duplicate matching should recognize the ignored canonical transaction and avoid presenting it again.

---

# 18. Editing an Auto-Added Expense

The user must be able to correct an automatically categorized expense using the existing expense edit flow.

Changing the category of one expense should **not automatically rewrite the merchant rule** unless the user explicitly chooses to update the rule.

Optional UX:

```text
Change only this transaction
Update future ABC MART transactions too
```

---

# 19. App Startup / Resume Behaviour

When the expense application is opened or resumed:

1. Query pending review count.
2. Show a non-blocking indicator.
3. Do not force a modal immediately unless existing product design requires it.
4. User can enter the review queue.

Example:

```text
Dashboard

Today: ₹1,420 spent

⚠ 3 transactions need review
```

---

# 20. Pending Review Screen

Recommended capabilities:

```text
Pending transactions

₹500  ABC STORE
Today, 10:31 AM
[Categorize] [Ignore]

₹250  UNKNOWN
Today, 11:02 AM
[Categorize] [Ignore]
```

Support:

- Categorize/add.
- Ignore.
- Optional bulk ignore.
- Safe loading/error states.
- No duplicated rows for the same canonical transaction.
- Sorted newest first by default.

---

# 21. Persistence

Detection must work even when the React Native UI is not running.

Therefore, the native listener should persist detected data through a storage/repository layer that is available in the background.

Do not depend on an active React Native JavaScript runtime for correctness.

Choose the persistence mechanism that fits the existing app, for example SQLite, Room, or the existing React Native database.

If the current project already uses a database, integrate with that architecture rather than introducing a second database without need.

If direct sharing between Kotlin and the existing JS database is unsafe or impractical, create a clean native queue/database and sync it into the app repository through the native bridge.

Document whichever approach is chosen.

---

# 22. Concurrency

Notifications may arrive nearly simultaneously.

Example:

```text
10:30:01 PhonePe notification
10:30:01 Bank notification
10:30:02 Messages notification
```

Deduplication and persistence must be concurrency-safe.

Use:

- database transactions
- unique constraints
- serialized repository writes or appropriate locking
- idempotent upsert logic

Do not rely on in-memory state only.

---

# 23. Notification Updates and Removals

Apps can update/repost notifications.

Handle `onNotificationPosted` idempotently.

A payment app may first post:

```text
Processing payment...
```

and later update it to:

```text
Payment successful
```

The processing notification must not create an expense. The successful update may create the candidate.

Do not delete an expense merely because the originating Android notification is later removed/dismissed.

---

# 24. Time Handling

Store timestamps consistently.

Recommended:

```text
UTC timestamp internally
local timezone only for display
```

Potential timestamps:

- transaction timestamp parsed from notification
- Android notification posted timestamp
- listener received timestamp

Store both transaction/occurred time and detection time if useful.

For duplicate matching, prefer parsed transaction time if trustworthy.

---

# 25. Privacy and Security

This feature processes sensitive financial notification content.

Requirements:

- Request only Notification Access required for the feature.
- Do not request SMS inbox permissions.
- Do not upload raw notification content to a server unless explicitly required by future architecture.
- Prefer on-device processing for this feature.
- Avoid logging full bank messages, account numbers, UPI IDs, transaction IDs, or notification content in production logs.
- Redact sensitive identifiers in debug logs.
- Store only required data.
- Never store UPI PINs or OTPs.
- Reject OTP messages immediately and never persist OTP values.

---

# 26. Logging

Use structured development logs for debugging.

Suggested events:

```text
notification_received
source_supported
candidate_parsed
candidate_rejected
duplicate_exact
duplicate_reference
duplicate_fuzzy
candidate_pending
expense_auto_added
candidate_ignored
```

Never log full notification bodies in release builds.

---

# 27. Parser Architecture

Avoid one enormous regex file.

Use parser interfaces.

Example:

```kotlin
interface TransactionNotificationParser {
    fun canHandle(notification: NormalizedNotification): Boolean
    fun parse(notification: NormalizedNotification): ParseResult
}
```

Suggested result:

```kotlin
sealed class ParseResult {
    data class Transaction(val candidate: CandidateData) : ParseResult()
    data class Ignore(val reason: String) : ParseResult()
    data class Unsupported(val reason: String) : ParseResult()
}
```

Parser order:

```text
package-specific parser
        ↓
known bank parser
        ↓
known SMS-bank-message parser
        ↓
conservative generic parser
```

---

# 28. Generic Parser Safety Rule

The generic parser must prefer false negatives over false positives.

It is better to miss a transaction than to automatically add an incorrect expense.

A generic candidate should normally go to `PENDING_REVIEW` unless a confirmed merchant rule and strong debit-success parsing are available.

---

# 29. User Controls

Provide a settings section such as:

```text
Automatic Transaction Detection

Status: Enabled
Notification access: Granted
Auto-add known merchants: ON
Manage merchant rules
```

If notification permission/access is revoked, show a graceful state without crashing.

---

# 30. Error Handling

The feature must never crash the host expense app because of a malformed third-party notification.

Handle:

- null title
- null text
- missing extras
- unexpected `CharSequence`
- unsupported notification layouts
- notification with image only
- notification containing non-INR currency
- malformed amount
- extremely large amount
- Unicode characters
- localization differences
- duplicate callback
- database temporarily unavailable
- native bridge unavailable
- app restart during processing

Errors should result in safe rejection/retry where appropriate.

---

# 31. Testing Strategy

Implement tests as part of each step.

Do not wait until the end to add tests.

Tests should cover:

```text
unit
integration
database/idempotency
native parser
React Native/native bridge
UI
manual Android-device verification
```

---

# 32. Unit Tests — Amount Parsing

Test:

```text
₹500
₹ 500
Rs 500
Rs.500
Rs. 500.00
INR 500
₹1,250
₹1,250.50
₹1,00,000
₹0.50
```

Invalid:

```text
₹
Rs.
500 points
₹abc
```

Ensure money is represented accurately.

---

# 33. Unit Tests — Transaction Classification

Positive debit examples:

```text
Paid ₹500 to ABC Store
₹500 debited from your account
Sent ₹250 to John
Payment of Rs.799 successful
UPI payment of ₹1,200 completed
```

Negative examples:

```text
Payment of ₹500 failed
₹500 payment pending
₹500 credited
Received ₹500
Refund of ₹500 received
Earn ₹500 cashback
Your OTP is 123456
₹500 collect request received
Low balance alert
Credit card bill ₹500 due tomorrow
```

Ensure only successful outgoing transactions become expense candidates.

---

# 34. Unit Tests — Exact Deduplication

Scenario: same notification callback occurs twice.

Expected:

```text
1 canonical transaction
0 duplicate expenses
```

---

# 35. Unit Tests — Cross-Source Deduplication

Scenario:

```text
PhonePe:
Paid ₹500 to ABC Store
10:30:00

Bank SMS notification:
Rs.500 debited via UPI from XX1234
10:30:20
```

Expected:

```text
1 canonical transaction
1 expense/pending item
sources merged
```

---

# 36. Unit Tests — Same Amount But Separate Transactions

Scenario:

```text
10:30:00 ₹500 to ABC Store
10:30:40 ₹500 to XYZ Store
```

Expected:

```text
2 transactions
```

Never deduplicate solely by amount.

---

# 37. Unit Tests — Same Merchant, Same Amount, Real Repeated Purchase

Scenario:

```text
10:30 ₹100 to Cafe, ref=A
10:34 ₹100 to Cafe, ref=B
```

Expected:

```text
2 transactions
```

---

# 38. Unit Tests — Reference ID Deduplication

Two sources report the same UPI/RRN/reference ID.

Expected:

```text
1 transaction
```

even if merchant wording or timestamps differ slightly.

---

# 39. Unit Tests — Different Reference IDs

Same amount and merchant, but different non-empty transaction references.

Expected:

```text
2 transactions
```

---

# 40. Unit Tests — Notification Update

Sequence:

```text
Payment processing
        ↓
Payment successful
```

Expected:

```text
processing → no expense
successful update → exactly one transaction
```

---

# 41. Unit Tests — Failed Payment Followed by Success

Sequence:

```text
Payment failed ₹500
new successful payment ₹500
```

Expected:

```text
failed notification rejected
successful notification added once
```

Do not let a failed-event fingerprint block a later successful payment.

---

# 42. Unit Tests — Pending Followed by Success

Sequence:

```text
Payment pending
Payment successful
```

Expected:

```text
pending is not an expense
success becomes transaction
```

---

# 43. Unit Tests — Credit / Received Money

Scenario:

```text
₹2,000 credited
Received ₹2,000 from John
```

Expected: no expense created.

---

# 44. Unit Tests — Refund

Scenario:

```text
Refund of ₹450 received
```

Expected: no new expense created.

Do not automatically delete an earlier expense in V1 unless refund reconciliation is explicitly implemented later.

---

# 45. Unit Tests — Ignored Transaction Reappears

1. Transaction detected.
2. User ignores it.
3. Another source reports the same transaction later.

Expected:

```text
transaction remains ignored
no pending item
no expense
```

---

# 46. Unit Tests — Auto-Add Rule

Rule:

```text
swiggy → Food
autoAdd = true
```

Notification:

```text
Paid ₹350 to Swiggy
```

Expected:

```text
expense created automatically
category = Food
no pending review item
```

---

# 47. Unit Tests — Unknown Merchant

Notification:

```text
Paid ₹350 to New Merchant
```

Expected:

```text
no expense yet
1 pending review transaction
```

---

# 48. Unit Tests — User Creates Rule

Flow:

1. Unknown merchant enters pending.
2. User chooses Food.
3. User enables "Always categorize this merchant".
4. Next transaction from same normalized merchant arrives.

Expected:

```text
first transaction confirmed manually
merchant rule created
second transaction auto-added
```

---

# 49. Unit Tests — Rule Not Requested

Flow:

1. Unknown merchant enters pending.
2. User chooses Food.
3. User does NOT select "Always categorize".

Expected:

```text
transaction added
no merchant auto-add rule created
next transaction remains pending
```

---

# 50. Database / Idempotency Tests

Test concurrent processing.

Simulate multiple tasks handling equivalent candidates at the same time.

Expected:

```text
1 canonical transaction
maximum 1 expense
no database corruption
```

Also restart processor and replay historical callbacks.

Expected: no duplicate expenses.

---

# 51. Integration Tests

Test complete pipeline:

```text
Raw notification
    ↓
Extraction
    ↓
Parser
    ↓
Normalization
    ↓
Deduplication
    ↓
Persistence
    ↓
Category rule
    ↓
Expense or pending review
```

Verify storage contents after every scenario.

---

# 52. UI Tests

Test:

- pending count visible
- empty pending state
- pending list rendering
- category selection
- add
- ignore
- auto-add rule checkbox/toggle
- duplicate entries never shown twice
- app reload maintains state
- permission disabled screen
- permission enabled screen
- revoked permission handling

---

# 53. Manual Android Device Test Matrix

Use at least one real Android device.

Test supported apps available on the test device.

Suggested matrix:

```text
Google Pay successful payment
PhonePe successful payment
Paytm successful payment
bank app debit notification
bank SMS notification through Messages
payment-app + bank notification duplicate
payment-app + bank SMS duplicate
failed payment
pending payment
credit received
refund
same amount twice
same merchant twice
two rapid payments
notification delayed by several minutes
notification access revoked
device reboot
app force-stop / reopen
expense app closed while payment occurs
expense app in background
expense app in foreground
```

Record observed real notification formats because third-party apps may change wording.

Keep parser fixtures based on anonymized samples.

---

# 54. Parser Fixtures

Create anonymized fixtures.

Example:

```text
fixtures/
  google_pay/
    successful_payment_01.json
    successful_payment_02.json
    failed_payment.json

  phonepe/
    successful_payment_01.json
    credit_received.json

  bank/
    bank_debit_01.json
    bank_debit_02.json

  sms_notification/
    debit_01.json
    debit_02.json
```

Never commit real account numbers, UPI IDs, phone numbers, or personal merchant data.

---

# 55. Implementation Phases

## Phase 1 — Architecture Inspection

Before coding:

1. Inspect existing React Native architecture.
2. Identify database/storage.
3. Identify expense creation service/repository.
4. Identify category model.
5. Identify navigation/dashboard.
6. Identify Android package/min SDK/target SDK.
7. Identify existing native modules.
8. Identify test frameworks.

Produce a short implementation note before changing code.

Do not rewrite unrelated existing features.

## Phase 2 — Domain Models and Repository

Implement:

```text
TransactionCandidate
MerchantCategoryRule
transaction states
repository
unique/idempotency constraints
```

Tests first or alongside implementation.

## Phase 3 — Parsing Core

Implement platform-independent parsing/normalization utilities where possible:

```text
amount parser
status classifier
direction classifier
merchant normalizer
reference parser
fingerprinting
```

Complete unit tests before connecting live notifications.

## Phase 4 — Deduplication Engine

Implement:

```text
exact duplicate
reference duplicate
canonical duplicate
cross-source fuzzy duplicate
merge behaviour
```

Deduplication tests must pass before expense auto-creation is enabled.

## Phase 5 — Android Notification Listener

Implement native Kotlin service.

Add required Android manifest/service configuration.

Expose notification access status and a way to open notification-access settings.

Connect incoming notification events to transaction processing.

Do not add user-visible alerts.

## Phase 6 — Source Parsers

Implement parsers incrementally.

Suggested order:

```text
1. Google Pay or PhonePe
2. second major UPI app
3. bank notification parser
4. SMS-app bank notification parser
5. conservative generic parser
```

Each parser must include fixtures and tests.

## Phase 7 — Pending Review UI

Implement:

```text
pending count
pending screen
categorize
add
ignore
```

Use existing app UI patterns.

## Phase 8 — Merchant Rules / Auto-Add

Implement:

```text
remember merchant category
auto-add confirmed merchant
manage merchant rules
```

Never auto-create a rule without explicit user confirmation.

## Phase 9 — End-to-End Testing

Test complete real-device flows.

Ensure:

```text
one real payment = one expense
```

even when multiple notifications appear.

## Phase 10 — Hardening

Add:

```text
concurrency tests
reboot/restart tests
permission revoke tests
malformed notification tests
privacy log review
performance checks
database migration tests
```

---

# 56. Acceptance Criteria

## Detection

- [ ] App can detect supported successful debit/payment notifications when notification access is enabled.
- [ ] Detection works while the expense app UI is closed/backgrounded where Android permits.
- [ ] No `READ_SMS` permission is used.
- [ ] SMS inbox is never queried.

## Filtering

- [ ] Failed transactions do not create expenses.
- [ ] Pending transactions do not create expenses.
- [ ] OTP messages do not create expenses.
- [ ] Credits do not create expenses.
- [ ] Refunds do not create expenses.
- [ ] Promotional notifications do not create expenses.

## Duplicate Prevention

- [ ] Repeated callback for the same notification does not duplicate.
- [ ] Payment-app + bank-app notification does not duplicate.
- [ ] Payment-app + bank-SMS notification does not duplicate.
- [ ] Same amount for different merchants remains separate.
- [ ] Different transaction references remain separate.
- [ ] Duplicate detection works under concurrent callbacks.
- [ ] Replay after restart does not duplicate expenses.

## Categorization

- [ ] Confirmed merchant rules auto-add expenses.
- [ ] Unknown merchants remain pending.
- [ ] User can categorize pending transaction.
- [ ] User can ignore pending transaction.
- [ ] Ignored transaction does not reappear through duplicate source.
- [ ] User can explicitly create/update a merchant auto-category rule.

## UX

- [ ] No extra notification is sent for every detected transaction.
- [ ] Pending count appears inside the app.
- [ ] Pending transactions can be reviewed later.
- [ ] Revoked notification access is handled gracefully.

## Privacy

- [ ] Full financial notification contents are not logged in production.
- [ ] OTP values are never stored.
- [ ] Sensitive identifiers are redacted where logging is necessary.

## Testing

- [ ] Unit tests cover parsing and classification.
- [ ] Unit tests cover deduplication.
- [ ] Integration tests cover complete processing.
- [ ] Database idempotency/concurrency tests pass.
- [ ] UI tests pass.
- [ ] Real-device manual test matrix has been executed.

---

# 57. Definition of Done

Do not consider the feature finished merely because a notification can be read.

The feature is done when:

```text
1 real payment
+ multiple possible source notifications
= exactly 1 canonical transaction
= at most 1 expense
```

and:

```text
Known category → automatically added
Unknown category → silently waits for review
Ignored → stays ignored
Failed/credit/OTP/promotional → never becomes expense
```

All critical paths must be covered by automated tests.

---

# 58. Codex Implementation Instructions

When implementing this plan:

1. First inspect the existing repository and reuse its architecture.
2. Do not rewrite unrelated expense-tracker code.
3. Do not introduce SMS inbox permissions.
4. Prefer small, testable components.
5. Keep Android platform code separate from transaction business logic.
6. Implement database-level idempotency, not only in-memory duplicate checks.
7. Add tests with every implementation phase.
8. Do not assume third-party notification text is stable.
9. Keep parser samples anonymized.
10. Prefer conservative detection over false expense creation.
11. Run the project's existing lint/typecheck/test commands after each major phase.
12. Fix regressions before continuing.
13. At the end, provide:
    - files changed,
    - architecture summary,
    - permissions added,
    - parser sources supported,
    - deduplication rules,
    - automated test results,
    - manual tests still required,
    - known limitations.
14. Do not silently reduce the duplicate-detection requirements.

The most important correctness requirement is:

> Multiple notifications describing the same real-world payment must never create multiple expenses.
