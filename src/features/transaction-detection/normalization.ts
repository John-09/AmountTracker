const MERCHANT_ALIASES: readonly [RegExp, string][] = [
  [/\bswiggy\b/i, 'swiggy'],
  [/\bzomato\b/i, 'zomato'],
  [/\buber\b/i, 'uber'],
  [/\bamazon\b/i, 'amazon'],
  [/\bflipkart\b/i, 'flipkart'],
];

export function normalizeNotificationText(value: string | null | undefined): string {
  return (value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function normalizeMerchant(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const casefolded = value.normalize('NFKC').toLowerCase().trim();
  const alias = MERCHANT_ALIASES.find(([pattern]) => pattern.test(casefolded));
  if (alias) return alias[1];

  const withoutOrderSuffix = casefolded
    .replace(/\*(?:order|txn|ref)?[a-z0-9-]+.*$/i, '')
    .replace(/\b(?:order|txn|transaction|reference|ref)\s*(?:id|no)?\s*[:#-]?\s*[a-z0-9-]{5,}.*$/i, '')
    .replace(/\b(?:private|pvt|limited|ltd|systems|india)\b/gi, ' ')
    .replace(/[.,:;|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return withoutOrderSuffix || null;
}

export function normalizeTransactionReference(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return normalized.length >= 6 ? normalized : null;
}

export function extractTransactionReference(text: string): string | null {
  const patterns = [
    /\b(?:upi\s+(?:transaction\s+)?(?:ref(?:erence)?|id|no)|utr|rrn)\s*[:#-]?\s*([a-z0-9-]{6,35})\b/i,
    /\b(?:transaction\s+id|txn\s+id|reference\s+(?:id|no)|ref\s+no)\s*[:#-]?\s*([a-z0-9-]{6,35})\b/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const normalized = normalizeTransactionReference(match?.[1]);
    if (normalized) return normalized;
  }
  return null;
}

export function extractAccountHint(text: string): string | null {
  const match = text.match(
    /\b(?:a\/?c|acct|account|card)\s*(?:no\.?\s*)?(?:ending\s*)?(?:in\s*)?([xX*•]{2,}\s*\d{3,4}|\d{3,4})\b/i,
  );
  if (!match) return null;
  return match[1].replace(/[\s•]/g, '').toUpperCase();
}

export function extractMerchant(text: string): string | null {
  const patterns = [
    /\b(?:paid|sent)(?:\s+(?:inr|rs\.?|₹)?\s*[\d,.]+)?\s+to\s+(.+?)(?=\s+(?:using|via|from|on|ref|upi\s+(?:ref|id))\b|[.\n]|$)/i,
    /\btransferred\s+to\s+(.+?)(?=\s+(?:using|via|from|on|ref)\b|[.\n]|$)/i,
    /\bpurchase(?:\s+of\s+(?:inr|rs\.?|₹)?\s*[\d,.]+)?\s+(?:at|from)\s+(.+?)(?=\s+(?:using|via|from|on|ref)\b|[.\n]|$)/i,
  ];
  for (const pattern of patterns) {
    const merchant = text.match(pattern)?.[1]?.trim();
    if (merchant) return merchant;
  }
  return null;
}
