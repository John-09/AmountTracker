import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';

import TransactionNotificationListener from '../../modules/transaction-notification-listener';
import { processRawNotification } from '@/features/transaction-detection/processor';

export function isTransactionDetectionAvailable(): boolean {
  return (
    Platform.OS === 'android' &&
    TransactionNotificationListener !== null &&
    TransactionNotificationListener.isFeatureEnabled()
  );
}

export function isNotificationAccessEnabled(): boolean {
  return TransactionNotificationListener?.isNotificationAccessEnabled() ?? false;
}

export function openNotificationAccessSettings(): void {
  if (!TransactionNotificationListener) {
    throw new Error('Automatic transaction detection is available only in the Android app.');
  }
  TransactionNotificationListener.openNotificationAccessSettings();
}

export async function importQueuedTransactionNotifications(
  db: SQLiteDatabase,
): Promise<number> {
  if (!isTransactionDetectionAvailable() || !TransactionNotificationListener) return 0;

  let imported = 0;
  for (let batchNumber = 0; batchNumber < 5; batchNumber += 1) {
    const queued = await TransactionNotificationListener.getPendingNotificationsAsync(50);
    if (queued.length === 0) break;

    const acknowledged: number[] = [];
    for (const notification of queued) {
      try {
        await processRawNotification(db, notification);
        acknowledged.push(notification.queueId);
        imported += 1;
      } catch {
        // Leave this row in the native queue so a later app launch can retry it.
      }
    }
    if (acknowledged.length) {
      await TransactionNotificationListener.acknowledgeNotificationsAsync(acknowledged);
    }
    if (acknowledged.length !== queued.length) break;
  }
  return imported;
}
