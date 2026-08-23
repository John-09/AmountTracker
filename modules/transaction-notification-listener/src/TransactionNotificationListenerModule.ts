import { requireOptionalNativeModule } from 'expo-modules-core';

import type { TransactionNotificationListenerModuleType } from './TransactionNotificationListener.types';

export default requireOptionalNativeModule<TransactionNotificationListenerModuleType>(
  'TransactionNotificationListener',
);
