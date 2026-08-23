import type { TransactionSourceType } from '@/types';

export interface FinancialNotificationSource {
  packageName: string;
  sourceType: TransactionSourceType;
  label: string;
}

export const FINANCIAL_NOTIFICATION_SOURCES: readonly FinancialNotificationSource[] = [
  { packageName: 'com.google.android.apps.nbu.paisa.user', sourceType: 'PAYMENT_APP', label: 'Google Pay' },
  { packageName: 'com.phonepe.app', sourceType: 'PAYMENT_APP', label: 'PhonePe' },
  { packageName: 'net.one97.paytm', sourceType: 'PAYMENT_APP', label: 'Paytm' },
  { packageName: 'in.org.npci.upiapp', sourceType: 'PAYMENT_APP', label: 'BHIM' },
  { packageName: 'com.snapwork.hdfc', sourceType: 'BANK_APP', label: 'HDFC Bank' },
  { packageName: 'com.sbi.lotusintouch', sourceType: 'BANK_APP', label: 'State Bank of India' },
  { packageName: 'com.csam.icici.bank.imobile', sourceType: 'BANK_APP', label: 'ICICI Bank' },
  { packageName: 'com.axis.mobile', sourceType: 'BANK_APP', label: 'Axis Bank' },
  { packageName: 'com.msf.kbank.mobile', sourceType: 'BANK_APP', label: 'Kotak Bank' },
  { packageName: 'com.google.android.apps.messaging', sourceType: 'SMS_NOTIFICATION', label: 'Google Messages' },
  { packageName: 'com.samsung.android.messaging', sourceType: 'SMS_NOTIFICATION', label: 'Samsung Messages' },
] as const;

const SOURCE_BY_PACKAGE = new Map(
  FINANCIAL_NOTIFICATION_SOURCES.map((source) => [source.packageName, source]),
);

export function getFinancialSource(packageName: string): FinancialNotificationSource | null {
  return SOURCE_BY_PACKAGE.get(packageName) ?? null;
}

export function isSupportedFinancialPackage(packageName: string): boolean {
  return SOURCE_BY_PACKAGE.has(packageName);
}
