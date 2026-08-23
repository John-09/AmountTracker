import { parseBackupPayload } from '@/services/backup';

jest.mock('@/services/notifications', () => ({
  cancelAllTrackedReminders: jest.fn(),
  syncReminderSchedule: jest.fn(),
}));

const settings = {
  currency: 'INR' as const,
  locale: 'en-IN' as const,
  reminderEnabled: false,
  reminderHour: 21,
  reminderMinute: 0,
  reminderMessage: 'Add expense for today.',
  lastBackupAt: null,
};

describe('notification-aware backup validation', () => {
  test('upgrades a valid version 1 backup with empty detection data', () => {
    const parsed = parseBackupPayload({
      schemaVersion: 1,
      exportedAt: '2026-08-23T12:00:00.000Z',
      categories: [],
      entries: [],
      settings,
    });

    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.transactionCandidates).toEqual([]);
    expect(parsed.merchantCategoryRules).toEqual([]);
    expect(parsed.processedNotificationFingerprints).toEqual([]);
  });

  test('rejects a merchant rule whose category is missing', () => {
    expect(() =>
      parseBackupPayload({
        schemaVersion: 2,
        exportedAt: '2026-08-23T12:00:00.000Z',
        categories: [],
        entries: [],
        settings,
        transactionCandidates: [],
        merchantCategoryRules: [
          {
            id: 'rule-1',
            merchantNormalized: 'abc store',
            categoryId: 'missing-category',
            autoAdd: true,
            createdByUser: true,
            createdAt: '2026-08-23T12:00:00.000Z',
            updatedAt: '2026-08-23T12:00:00.000Z',
          },
        ],
        processedNotificationFingerprints: [],
      }),
    ).toThrow('merchant rule references a missing category');
  });
});
