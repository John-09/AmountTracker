import type {
  ParsedTransactionData,
  RawNotification,
} from '@/types';

import { parseInrAmountToPaise } from './amount';
import {
  buildCanonicalFingerprintMaterial,
  buildRawFingerprintMaterial,
  sha256,
} from './fingerprints';
import {
  extractAccountHint,
  extractTransactionReference,
  normalizeMerchant,
} from './normalization';
import { selectTransactionParser } from './parser-registry';
import { getFinancialSource } from './sources';

export { classifyTransactionText } from './classification';

export type ParseResult =
  | { kind: 'transaction'; candidate: ParsedTransactionData }
  | { kind: 'rejected'; reason: string; rawFingerprint: string }
  | { kind: 'unsupported'; reason: string; rawFingerprint: string };

export async function parseTransactionNotification(notification: RawNotification): Promise<ParseResult> {
  const rawFingerprint = notification.rawFingerprint ?? await sha256(buildRawFingerprintMaterial(notification));
  const source = getFinancialSource(notification.packageName);
  if (!source) return { kind: 'unsupported', reason: 'unsupported_package', rawFingerprint };

  const combined = [notification.title, notification.bigText, notification.text]
    .filter(Boolean)
    .join(' ')
    .normalize('NFKC');
  const sourceParser = selectTransactionParser(source);
  const parsedText = sourceParser.parse(combined);
  const classification = parsedText.classification;
  if (classification.rejectionReason) {
    return { kind: 'rejected', reason: classification.rejectionReason, rawFingerprint };
  }

  const amountPaise = parseInrAmountToPaise(combined);
  if (!amountPaise) return { kind: 'rejected', reason: 'missing_or_invalid_inr_amount', rawFingerprint };

  const merchantRaw = parsedText.merchantRaw;
  const partial = {
    amountPaise,
    currency: 'INR' as const,
    direction: classification.direction,
    status: classification.status,
    merchantRaw,
    merchantNormalized: normalizeMerchant(merchantRaw),
    transactionReference: extractTransactionReference(combined),
    accountHint: extractAccountHint(combined),
    sourcePackage: notification.packageName,
    sourceType: source.sourceType,
    paymentMethod: parsedText.paymentMethod,
    occurredAt: notification.postedAt,
    detectedAt: notification.receivedAt,
    rawFingerprint,
    notificationKey: notification.notificationKey ?? null,
  };
  const canonicalFingerprint = await sha256(buildCanonicalFingerprintMaterial(partial));

  return { kind: 'transaction', candidate: { ...partial, canonicalFingerprint } };
}
