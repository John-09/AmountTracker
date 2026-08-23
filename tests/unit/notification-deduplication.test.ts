import {
  findDuplicateCandidate,
  mergeCandidateData,
} from '@/features/transaction-detection/deduplication';
import type { ParsedTransactionData, TransactionCandidate } from '@/types';

function parsed(overrides: Partial<ParsedTransactionData> = {}): ParsedTransactionData {
  return {
    amountPaise: 50_000,
    currency: 'INR',
    direction: 'DEBIT',
    status: 'SUCCESS',
    merchantRaw: 'ABC Store',
    merchantNormalized: 'abc store',
    transactionReference: null,
    accountHint: null,
    sourcePackage: 'com.phonepe.app',
    sourceType: 'PAYMENT_APP',
    paymentMethod: 'UPI',
    occurredAt: Date.UTC(2026, 7, 1, 5, 0, 0),
    detectedAt: Date.UTC(2026, 7, 1, 5, 0, 1),
    rawFingerprint: 'raw-incoming',
    canonicalFingerprint: 'canonical-1',
    notificationKey: null,
    ...overrides,
  };
}

function existing(overrides: Partial<TransactionCandidate> = {}): TransactionCandidate {
  return {
    id: 'candidate-1',
    ...parsed({ rawFingerprint: 'raw-existing' }),
    processingState: 'PENDING_REVIEW',
    duplicateOf: null,
    expenseEntryId: null,
    sourcePackages: ['com.phonepe.app'],
    createdAt: '2026-08-01T05:00:01.000Z',
    updatedAt: '2026-08-01T05:00:01.000Z',
    ...overrides,
  };
}

describe('transaction deduplication', () => {
  test('matches the same reference across sources', () => {
    const current = existing({ transactionReference: '123456789012' });
    const incoming = parsed({
      transactionReference: '123456789012',
      sourcePackage: 'com.google.android.apps.messaging',
      sourceType: 'SMS_NOTIFICATION',
      merchantRaw: null,
      merchantNormalized: null,
    });
    expect(findDuplicateCandidate(incoming, [current])?.reason).toBe('transaction_reference');
  });

  test('merges payment app merchant with bank account detail', () => {
    const current = existing();
    const bank = parsed({
      sourcePackage: 'com.snapwork.hdfc',
      sourceType: 'BANK_APP',
      merchantRaw: null,
      merchantNormalized: null,
      accountHint: 'XX1234',
      transactionReference: '123456789012',
    });
    const merged = mergeCandidateData(current, bank);
    expect(merged.merchantNormalized).toBe('abc store');
    expect(merged.accountHint).toBe('XX1234');
    expect(merged.transactionReference).toBe('123456789012');
  });

  test('matches a bank/SMS duplicate with missing merchant only with cross-source UPI evidence', () => {
    const bank = parsed({
      sourcePackage: 'com.google.android.apps.messaging',
      sourceType: 'SMS_NOTIFICATION',
      merchantRaw: null,
      merchantNormalized: null,
      occurredAt: parsed().occurredAt + 20_000,
      canonicalFingerprint: 'canonical-bank-without-merchant',
    });
    expect(findDuplicateCandidate(bank, [existing()])?.reason).toBe('fuzzy_cross_source');
  });

  test('matches canonical merchant and amount evidence across payment sources', () => {
    const incoming = parsed({
      sourcePackage: 'com.google.android.apps.nbu.paisa.user',
      occurredAt: parsed().occurredAt + 30_000,
    });
    expect(findDuplicateCandidate(incoming, [existing()])?.reason).toBe('canonical_cross_source');
  });

  test('still matches another source after the canonical transaction was ignored', () => {
    const ignored = existing({ processingState: 'IGNORED' });
    const incoming = parsed({
      sourcePackage: 'com.google.android.apps.messaging',
      sourceType: 'SMS_NOTIFICATION',
      merchantRaw: null,
      merchantNormalized: null,
      occurredAt: parsed().occurredAt + 45_000,
      canonicalFingerprint: 'canonical-without-merchant',
    });
    expect(findDuplicateCandidate(incoming, [ignored])?.candidate.processingState).toBe('IGNORED');
  });

  test('keeps same amount for different merchants separate', () => {
    const incoming = parsed({
      merchantRaw: 'XYZ Store',
      merchantNormalized: 'xyz store',
      sourcePackage: 'com.google.android.apps.nbu.paisa.user',
      occurredAt: parsed().occurredAt + 40_000,
    });
    expect(findDuplicateCandidate(incoming, [existing()])).toBeNull();
  });

  test('keeps different non-empty references separate', () => {
    const current = existing({ transactionReference: 'REFERENCEA' });
    const incoming = parsed({
      transactionReference: 'REFERENCEB',
      sourcePackage: 'com.google.android.apps.nbu.paisa.user',
    });
    expect(findDuplicateCandidate(incoming, [current])).toBeNull();
  });

  test('keeps same merchant and amount with different references separate', () => {
    const current = existing({
      amountPaise: 10_000,
      merchantRaw: 'Cafe',
      merchantNormalized: 'cafe',
      transactionReference: 'CAFE0001',
    });
    const incoming = parsed({
      amountPaise: 10_000,
      merchantRaw: 'Cafe',
      merchantNormalized: 'cafe',
      transactionReference: 'CAFE0002',
      occurredAt: parsed().occurredAt + 60_000,
    });
    expect(findDuplicateCandidate(incoming, [current])).toBeNull();
  });

  test('matches a notification update by package and notification key', () => {
    const current = existing({ notificationKey: 'phonepe|payment|42' });
    const incoming = parsed({ notificationKey: 'phonepe|payment|42' });
    expect(findDuplicateCandidate(incoming, [current])?.reason).toBe('notification_key');
  });
});
