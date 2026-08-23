const INR_AMOUNT_PATTERN = /(?:₹|\brs\.?|\binr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;

export function parseInrAmountToPaise(value: string): number | null {
  const match = value.match(INR_AMOUNT_PATTERN);
  if (!match) return null;

  const normalized = match[1].replace(/,/g, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [rupeesText, fractionText = ''] = normalized.split('.');
  const rupees = Number(rupeesText);
  const paise = fractionText ? Number(fractionText.padEnd(2, '0')) : 0;
  if (!Number.isSafeInteger(rupees) || rupees < 0) return null;

  const total = rupees * 100 + paise;
  return Number.isSafeInteger(total) && total > 0 ? total : null;
}
