import type { ParsedTransactionData, TransactionCandidate } from '@/types';

export type DuplicateReason =
  | 'notification_key'
  | 'transaction_reference'
  | 'canonical_cross_source'
  | 'fuzzy_cross_source';

export interface DuplicateMatch {
  candidate: TransactionCandidate;
  reason: DuplicateReason;
}

function differentSource(incoming: ParsedTransactionData, existing: TransactionCandidate): boolean {
  return !existing.sourcePackages.includes(incoming.sourcePackage);
}

export function findDuplicateCandidate(
  incoming: ParsedTransactionData,
  existingCandidates: TransactionCandidate[],
): DuplicateMatch | null {
  for (const existing of existingCandidates) {
    if (
      incoming.notificationKey &&
      existing.notificationKey === incoming.notificationKey &&
      existing.sourcePackage === incoming.sourcePackage
    ) {
      return { candidate: existing, reason: 'notification_key' };
    }

    if (
      incoming.transactionReference &&
      existing.transactionReference === incoming.transactionReference
    ) {
      return { candidate: existing, reason: 'transaction_reference' };
    }

    if (
      incoming.transactionReference &&
      existing.transactionReference &&
      incoming.transactionReference !== existing.transactionReference
    ) {
      continue;
    }
    if (incoming.amountPaise !== existing.amountPaise || incoming.direction !== existing.direction) continue;
    if (
      incoming.merchantNormalized &&
      existing.merchantNormalized &&
      incoming.merchantNormalized !== existing.merchantNormalized
    ) {
      continue;
    }

    const timeDifference = Math.abs(incoming.occurredAt - existing.occurredAt);
    const isDifferentSource = differentSource(incoming, existing);
    if (
      isDifferentSource &&
      incoming.canonicalFingerprint === existing.canonicalFingerprint &&
      timeDifference <= 120_000
    ) {
      return { candidate: existing, reason: 'canonical_cross_source' };
    }
    if (!isDifferentSource || timeDifference > 120_000) continue;

    const sameMerchant = Boolean(
      incoming.merchantNormalized &&
      incoming.merchantNormalized === existing.merchantNormalized,
    );
    const sameAccount = Boolean(incoming.accountHint && incoming.accountHint === existing.accountHint);
    const oneMerchantMissing = !incoming.merchantNormalized || !existing.merchantNormalized;
    const bothUpi = incoming.paymentMethod === 'UPI' && existing.paymentMethod === 'UPI';
    if (sameMerchant || sameAccount || (oneMerchantMissing && bothUpi)) {
      return { candidate: existing, reason: 'fuzzy_cross_source' };
    }
  }
  return null;
}

export function mergeCandidateData(
  existing: TransactionCandidate,
  incoming: ParsedTransactionData,
): ParsedTransactionData {
  const incomingMerchantIsBetter =
    Boolean(incoming.merchantNormalized) &&
    (!existing.merchantNormalized ||
      (incoming.sourceType === 'PAYMENT_APP' && existing.sourceType !== 'PAYMENT_APP'));

  return {
    ...existing,
    merchantRaw: incomingMerchantIsBetter ? incoming.merchantRaw : existing.merchantRaw,
    merchantNormalized: incomingMerchantIsBetter
      ? incoming.merchantNormalized
      : existing.merchantNormalized,
    transactionReference: existing.transactionReference ?? incoming.transactionReference,
    accountHint: existing.accountHint ?? incoming.accountHint,
    paymentMethod:
      existing.paymentMethod === 'UNKNOWN' ? incoming.paymentMethod : existing.paymentMethod,
    occurredAt: Math.min(existing.occurredAt, incoming.occurredAt),
    detectedAt: Math.min(existing.detectedAt, incoming.detectedAt),
    canonicalFingerprint: incomingMerchantIsBetter
      ? incoming.canonicalFingerprint
      : existing.canonicalFingerprint,
  };
}
