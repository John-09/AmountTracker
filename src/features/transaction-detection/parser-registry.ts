import type { TransactionPaymentMethod } from '@/types';

import type { TransactionClassification } from './classification';
import { classifyTransactionText, detectPaymentMethod } from './classification';
import { extractMerchant } from './normalization';
import type { FinancialNotificationSource } from './sources';

export interface SourceParserResult {
  classification: TransactionClassification;
  merchantRaw: string | null;
  paymentMethod: TransactionPaymentMethod;
}

export interface TransactionNotificationParser {
  id:
    | 'google_pay'
    | 'phonepe'
    | 'paytm'
    | 'payment_app'
    | 'bank_app'
    | 'sms_bank_message'
    | 'conservative_generic';
  supports: (source: FinancialNotificationSource) => boolean;
  parse: (text: string) => SourceParserResult;
}

function extractBankMerchant(text: string): string | null {
  const direct = extractMerchant(text);
  if (direct) return direct;
  const patterns = [
    /\b(?:debited|spent)(?:\s+(?:inr|rs\.?|₹)?\s*[\d,.]+)?(?:\s+from\s+.+?)?\s+(?:at|to|towards)\s+(.+?)(?=\s+(?:on|via|using|upi|ref|txn|transaction)\b|[.\n]|$)/i,
    /\b(?:at|towards)\s+(.+?)(?=\s+(?:on|via|using|upi|ref|txn|transaction)\b|[.\n]|$)/i,
  ];
  for (const pattern of patterns) {
    const merchant = text.match(pattern)?.[1]?.trim();
    if (merchant) return merchant;
  }
  return null;
}

function parseWithMerchant(text: string, merchantRaw: string | null): SourceParserResult {
  return {
    classification: classifyTransactionText(text),
    merchantRaw,
    paymentMethod: detectPaymentMethod(text),
  };
}

export const TRANSACTION_PARSER_REGISTRY: readonly TransactionNotificationParser[] = [
  {
    id: 'google_pay',
    supports: (source) => source.packageName === 'com.google.android.apps.nbu.paisa.user',
    parse: (text) => parseWithMerchant(text, extractMerchant(text) ?? extractBankMerchant(text)),
  },
  {
    id: 'phonepe',
    supports: (source) => source.packageName === 'com.phonepe.app',
    parse: (text) => parseWithMerchant(text, extractMerchant(text) ?? extractBankMerchant(text)),
  },
  {
    id: 'paytm',
    supports: (source) => source.packageName === 'net.one97.paytm',
    parse: (text) => parseWithMerchant(text, extractMerchant(text) ?? extractBankMerchant(text)),
  },
  {
    id: 'payment_app',
    supports: (source) => source.sourceType === 'PAYMENT_APP',
    parse: (text) => parseWithMerchant(text, extractMerchant(text) ?? extractBankMerchant(text)),
  },
  {
    id: 'bank_app',
    supports: (source) => source.sourceType === 'BANK_APP',
    parse: (text) => parseWithMerchant(text, extractBankMerchant(text)),
  },
  {
    id: 'sms_bank_message',
    supports: (source) => source.sourceType === 'SMS_NOTIFICATION',
    parse: (text) => parseWithMerchant(text, extractBankMerchant(text)),
  },
  {
    id: 'conservative_generic',
    supports: () => true,
    parse: (text) => parseWithMerchant(text, extractMerchant(text)),
  },
];

export function selectTransactionParser(
  source: FinancialNotificationSource,
): TransactionNotificationParser {
  return TRANSACTION_PARSER_REGISTRY.find((parser) => parser.supports(source))!;
}
