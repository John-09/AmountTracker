import * as Crypto from 'expo-crypto';

import type { ParsedTransactionData, RawNotification } from '@/types';

import { normalizeNotificationText } from './normalization';

export function buildRawFingerprintMaterial(notification: RawNotification): string {
  const timestampBucket = Math.floor(notification.postedAt / 15_000);
  return [
    notification.packageName,
    normalizeNotificationText(notification.title),
    normalizeNotificationText(notification.text),
    normalizeNotificationText(notification.bigText),
    notification.notificationKey ?? '',
    timestampBucket,
  ].join('|');
}

export function buildCanonicalFingerprintMaterial(
  candidate: Pick<
    ParsedTransactionData,
    'direction' | 'amountPaise' | 'merchantNormalized' | 'accountHint' | 'paymentMethod' | 'occurredAt'
  >,
): string {
  const twoMinuteBucket = Math.floor(candidate.occurredAt / 120_000);
  return [
    candidate.direction,
    candidate.amountPaise,
    candidate.merchantNormalized ?? '',
    candidate.accountHint ?? '',
    candidate.paymentMethod,
    twoMinuteBucket,
  ].join('|');
}

export async function sha256(value: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value);
}
