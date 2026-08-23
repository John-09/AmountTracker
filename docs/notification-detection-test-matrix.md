# Notification transaction detection — physical Android test matrix

Use a fresh Android build after adding or changing the native listener. Expo Go cannot run this feature. Keep a JSON backup before testing with an existing ledger.

## Setup

- [ ] Install the current APK over the existing app and confirm old credits/expenses remain.
- [ ] Open Settings → Automatic transaction detection.
- [ ] Confirm the screen initially reports that notification access is required.
- [ ] Open Android notification-access settings, enable AmountTracker, and return.
- [ ] Confirm the app now reports access granted without crashing.
- [ ] Confirm Android's app-permission screen does not list SMS permission.

## Successful debit sources

For each app available on the device, make a small successful payment to a safe test merchant. Open AmountTracker after the source notification appears.

- [ ] Google Pay.
- [ ] PhonePe.
- [ ] Paytm.
- [ ] BHIM.
- [ ] Installed supported bank app.
- [ ] Bank debit message shown by Google Messages or Samsung Messages.

Expected: a confidently parsed debit appears once in Pending transactions when no merchant rule exists. An unfamiliar or ambiguous format may be ignored rather than guessed.

Record anonymized wording for a missed source—remove names, account digits, references, phone numbers, and identifiers before adding a fixture.

## Review and rules

- [ ] Dashboard count matches the pending list.
- [ ] Choose a category and add a pending payment; balance, today total, charts, and ledger update once.
- [ ] Ignore a pending payment; it disappears without changing the ledger.
- [ ] Review a known merchant with “Remember this merchant” off; its next payment still needs review.
- [ ] Review it with “Remember this merchant” on; the next successful payment auto-adds once.
- [ ] Edit the saved merchant rule's category and confirm the next payment uses it.
- [ ] Turn auto-add off for the rule and confirm the next payment returns to review.
- [ ] Remove the rule and confirm future payments return to review.
- [ ] Edit and delete an auto-added expense using the normal ledger flow.

## Duplicate scenarios

- [ ] Payment-app and bank-app notifications report the same reference: one canonical transaction and at most one expense.
- [ ] Payment-app and Messages notifications report the same reference: one transaction/expense.
- [ ] Three sources report the same payment close together: source labels merge and no duplicate row appears.
- [ ] The same notification is updated/reposted with the same Android notification key: no duplicate.
- [ ] Same merchant and amount with different references: two real transactions remain separate.
- [ ] Same amount at different merchants: transactions remain separate.
- [ ] Ignore a payment, then let another source report it: it stays ignored and does not reappear.

## Rejected notifications

Each case must produce no expense and no pending-review item.

- [ ] Failed/declined payment.
- [ ] Pending/processing payment.
- [ ] Incoming credit or money received.
- [ ] Refund or cashback.
- [ ] OTP/security-code notification.
- [ ] Collect/payment request.
- [ ] Promotion, reward, bill-due, or low-balance message.
- [ ] Notification without a valid INR amount.
- [ ] Unsupported app notification containing money-like text.

## Lifecycle and resilience

- [ ] Force-close the React Native UI, make a supported payment, then open the app; the queued payment imports.
- [ ] Reboot the phone, make a supported payment without first opening AmountTracker, then open it; verify Android restarted the listener and the payment imports.
- [ ] Revoke notification access while Settings is open and return; the status updates gracefully.
- [ ] With access revoked, normal manual expense, credit, reminder, dashboard, backup, and restore flows still work.
- [ ] Restore a version-2 JSON backup and verify pending items, ignored history, merchant rules, and linked expenses remain consistent.
- [ ] Restore a valid older version-1 backup and verify notification-detection tables start empty.

## Pass condition

For every real payment tested: one canonical transaction produces zero expenses while pending/ignored, or exactly one expense after confirmation/auto-add—never more than one.
