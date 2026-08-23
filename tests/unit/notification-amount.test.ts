import { parseInrAmountToPaise } from '@/features/transaction-detection/amount';

describe('notification INR amount parsing', () => {
  test.each([
    ['₹500', 50_000],
    ['₹ 500', 50_000],
    ['Rs 500', 50_000],
    ['Rs.500', 50_000],
    ['Rs. 500.00', 50_000],
    ['INR 500', 50_000],
    ['₹1,250', 125_000],
    ['₹1,250.50', 125_050],
    ['₹1,00,000', 10_000_000],
    ['₹0.50', 50],
  ])('parses %s exactly', (input, expected) => {
    expect(parseInrAmountToPaise(input)).toBe(expected);
  });

  test.each(['₹', 'Rs.', '500 points', '₹abc', '₹0'])('rejects %s', (input) => {
    expect(parseInrAmountToPaise(input)).toBeNull();
  });
});
