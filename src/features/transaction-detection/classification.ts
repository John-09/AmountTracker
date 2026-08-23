import type {
  TransactionDirection,
  TransactionPaymentMethod,
  TransactionStatus,
} from '@/types';

const OTP_PATTERN = /\b(?:otp|one[ -]?time password|verification code|security code)\b/i;
const FAILED_PATTERN = /\b(?:failed|declined|unsuccessful|reversed due to failure)\b/i;
const PENDING_PATTERN = /\b(?:pending|processing|in progress|initiated)\b/i;
const CREDIT_PATTERN = /\b(?:credited|received|money received|refund(?:ed)?|cashback earned)\b/i;
const NON_TRANSACTION_PATTERN = /\b(?:collect request|payment request|reward points?|bill .* due|low balance|login|pin warning|offer|sale)\b/i;
const DEBIT_PATTERN = /\b(?:paid|sent|debited|spent|purchase|transferred to|withdrawn)\b|\bpayment\b.*\b(?:successful|completed)\b|\bupi payment\b/i;

export interface TransactionClassification {
  direction: TransactionDirection;
  status: TransactionStatus;
  rejectionReason: string | null;
}

export function classifyTransactionText(text: string): TransactionClassification {
  if (OTP_PATTERN.test(text)) {
    return { direction: 'UNKNOWN', status: 'UNKNOWN', rejectionReason: 'sensitive_otp' };
  }
  if (FAILED_PATTERN.test(text)) {
    return { direction: 'DEBIT', status: 'FAILED', rejectionReason: 'failed_transaction' };
  }
  if (PENDING_PATTERN.test(text)) {
    return { direction: 'DEBIT', status: 'PENDING', rejectionReason: 'pending_transaction' };
  }
  if (CREDIT_PATTERN.test(text)) {
    return { direction: 'CREDIT', status: 'SUCCESS', rejectionReason: 'incoming_or_refund' };
  }
  if (NON_TRANSACTION_PATTERN.test(text)) {
    return { direction: 'UNKNOWN', status: 'UNKNOWN', rejectionReason: 'non_expense_event' };
  }
  if (DEBIT_PATTERN.test(text)) {
    return { direction: 'DEBIT', status: 'SUCCESS', rejectionReason: null };
  }
  return { direction: 'UNKNOWN', status: 'UNKNOWN', rejectionReason: 'insufficient_debit_evidence' };
}

export function detectPaymentMethod(text: string): TransactionPaymentMethod {
  if (/\bupi\b|@[a-z0-9.-]+\b/i.test(text)) return 'UPI';
  if (/\b(?:card|pos|visa|mastercard)\b/i.test(text)) return 'CARD';
  if (/\b(?:neft|imps|rtgs|bank transfer)\b/i.test(text)) return 'BANK_TRANSFER';
  return 'UNKNOWN';
}
