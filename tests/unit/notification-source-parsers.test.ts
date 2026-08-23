import { parseTransactionNotification } from '@/features/transaction-detection/parser';
import { selectTransactionParser } from '@/features/transaction-detection/parser-registry';
import { getFinancialSource } from '@/features/transaction-detection/sources';
import {
  rejectedNotificationFixtures,
  successfulDebitFixtures,
} from '../fixtures/notification-detection';

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (value: string) => `test-hash:${value}`),
}));

describe('source parser registry', () => {
  test.each(successfulDebitFixtures)(
    'routes $notification.packageName through $parserId and parses its debit',
    async (fixture) => {
      const source = getFinancialSource(fixture.notification.packageName);
      expect(source).not.toBeNull();
      expect(selectTransactionParser(source!).id).toBe(fixture.parserId);

      const result = await parseTransactionNotification(fixture.notification);
      expect(result.kind).toBe('transaction');
      if (result.kind !== 'transaction') return;
      expect(result.candidate.amountPaise).toBe(fixture.expectedAmountPaise);
      expect(result.candidate.merchantNormalized).toBe(fixture.expectedMerchant);
      expect(result.candidate.transactionReference).toBe(fixture.expectedReference);
      expect(result.candidate.direction).toBe('DEBIT');
      expect(result.candidate.status).toBe('SUCCESS');
    },
  );

  test.each(rejectedNotificationFixtures)(
    'rejects $reason without producing an expense candidate',
    async (fixture) => {
      const result = await parseTransactionNotification(fixture.notification);
      expect(result).toMatchObject({ kind: 'rejected', reason: fixture.reason });
    },
  );
});
