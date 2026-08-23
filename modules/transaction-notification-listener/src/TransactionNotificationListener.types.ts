export interface QueuedFinancialNotification {
  queueId: number;
  packageName: string;
  title: string | null;
  text: string | null;
  bigText: string | null;
  postedAt: number;
  notificationKey: string | null;
  receivedAt: number;
  rawFingerprint: string;
}

export interface TransactionNotificationListenerModuleType {
  isFeatureEnabled(): boolean;
  isNotificationAccessEnabled(): boolean;
  openNotificationAccessSettings(): void;
  getPendingNotificationsAsync(limit: number): Promise<QueuedFinancialNotification[]>;
  acknowledgeNotificationsAsync(queueIds: number[]): Promise<void>;
}
