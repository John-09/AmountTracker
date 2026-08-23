import { classifyTransactionText } from '@/features/transaction-detection/parser';
import {
  extractAccountHint,
  extractMerchant,
  extractTransactionReference,
  normalizeMerchant,
} from '@/features/transaction-detection/normalization';

describe('notification transaction classification', () => {
  test.each([
    'Paid ₹500 to ABC Store',
    '₹500 debited from your account',
    'Sent ₹250 to John',
    'Payment of Rs.799 successful',
    'UPI payment of ₹1,200 completed',
  ])('accepts successful debit: %s', (text) => {
    expect(classifyTransactionText(text)).toEqual({
      direction: 'DEBIT',
      status: 'SUCCESS',
      rejectionReason: null,
    });
  });

  test.each([
    'Payment of ₹500 failed',
    '₹500 payment pending',
    '₹500 credited',
    'Received ₹500',
    'Refund of ₹500 received',
    'Earn ₹500 cashback',
    'Your OTP is 123456',
    '₹500 collect request received',
    'Low balance alert',
    'Credit card bill ₹500 due tomorrow',
  ])('rejects non-expense: %s', (text) => {
    expect(classifyTransactionText(text).rejectionReason).not.toBeNull();
  });

  test('extracts and normalizes useful payment details', () => {
    const text = 'Paid ₹500 to SWIGGY LIMITED via UPI. UPI Ref: 1234-5678-9012 from A/c XX1234';
    const merchant = extractMerchant(text);
    expect(merchant).toBe('SWIGGY LIMITED');
    expect(normalizeMerchant(merchant)).toBe('swiggy');
    expect(extractTransactionReference(text)).toBe('123456789012');
    expect(extractAccountHint(text)).toBe('XX1234');
  });

  test.each([
    ['SWIGGY LIMITED', 'swiggy'],
    ['Swiggy', 'swiggy'],
    ['SWIGGY*ORDER123', 'swiggy'],
    ['Uber India Systems Pvt Ltd', 'uber'],
    ['UBER', 'uber'],
  ])('normalizes merchant %s', (input, expected) => {
    expect(normalizeMerchant(input)).toBe(expected);
  });
});
