import type { RawNotification } from '@/types';

const POSTED_AT = Date.UTC(2026, 7, 23, 14, 30, 0);

function notification(
  packageName: string,
  title: string,
  text: string,
  key: string,
): RawNotification {
  return {
    packageName,
    title,
    text,
    bigText: null,
    postedAt: POSTED_AT,
    receivedAt: POSTED_AT + 500,
    notificationKey: key,
    rawFingerprint: `fixture-${key}`,
  };
}

export const successfulDebitFixtures = [
  {
    parserId: 'google_pay',
    expectedAmountPaise: 50_000,
    expectedMerchant: 'abc store',
    expectedReference: '123456789012',
    notification: notification(
      'com.google.android.apps.nbu.paisa.user',
      'Payment successful',
      'Paid ₹500.00 to ABC STORE via UPI. UPI Ref: 1234-5678-9012',
      'gpay-success',
    ),
  },
  {
    parserId: 'phonepe',
    expectedAmountPaise: 25_000,
    expectedMerchant: 'cafe',
    expectedReference: '887766554433',
    notification: notification(
      'com.phonepe.app',
      'Payment Successful',
      '₹250 paid to CAFE via UPI. Transaction ID: 887766554433',
      'phonepe-success',
    ),
  },
  {
    parserId: 'paytm',
    expectedAmountPaise: 19_900,
    expectedMerchant: 'metro store',
    expectedReference: '112233445566',
    notification: notification(
      'net.one97.paytm',
      'Payment successful',
      'You paid Rs.199 to METRO STORE via UPI. UPI Ref: 112233445566',
      'paytm-success',
    ),
  },
  {
    parserId: 'bank_app',
    expectedAmountPaise: 87_500,
    expectedMerchant: 'abc mart',
    expectedReference: '445566778899',
    notification: notification(
      'com.snapwork.hdfc',
      'Debit alert',
      'INR 875.00 debited from A/c XX1234 towards ABC MART. UPI Ref No: 445566778899',
      'hdfc-success',
    ),
  },
  {
    parserId: 'sms_bank_message',
    expectedAmountPaise: 125_000,
    expectedMerchant: 'swiggy',
    expectedReference: '998877665544',
    notification: notification(
      'com.google.android.apps.messaging',
      'HDFC Bank',
      'Rs.1,250 debited from A/c XX5678 towards SWIGGY. UPI Ref No 998877665544',
      'messages-success',
    ),
  },
] as const;

export const rejectedNotificationFixtures = [
  {
    reason: 'failed_transaction',
    notification: notification('com.phonepe.app', 'Payment failed', 'Payment of ₹500 failed', 'failed'),
  },
  {
    reason: 'pending_transaction',
    notification: notification('com.phonepe.app', 'Processing', '₹500 payment pending', 'pending'),
  },
  {
    reason: 'incoming_or_refund',
    notification: notification('com.phonepe.app', 'Money received', '₹500 credited to your account', 'credit'),
  },
  {
    reason: 'incoming_or_refund',
    notification: notification('com.phonepe.app', 'Refund', 'Refund of ₹500 received', 'refund'),
  },
  {
    reason: 'sensitive_otp',
    notification: notification('com.google.android.apps.messaging', 'Bank OTP', 'OTP 123456 for INR 500 purchase', 'otp'),
  },
  {
    reason: 'non_expense_event',
    notification: notification('net.one97.paytm', 'Special offer', 'Get ₹500 cashback in today’s sale', 'promo'),
  },
] as const;
