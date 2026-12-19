import { createHmac, timingSafeEqual } from 'node:crypto';

/** Checks that GitHub sent exactly these bytes. Takes equally long for any wrong value. */
export function isValidSignature(body: Buffer, signature: unknown, secret: string): boolean {
  if (typeof signature !== 'string') return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`);
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
