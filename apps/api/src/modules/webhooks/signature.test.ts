import { expect, it } from 'vitest';
import { isValidSignature } from './signature.js';

// The example from GitHub's documentation on validating webhook deliveries.
const secret = "It's a Secret to Everybody";
const body = Buffer.from('Hello, World!');
const signature = 'sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17';

it("accepts GitHub's documented example", () => {
  expect(isValidSignature(body, signature, secret)).toBe(true);
});

it.each([
  ['a changed body', Buffer.from('Hello, World?'), signature, secret],
  ['another secret', body, signature, 'other'],
  ['a missing signature', body, undefined, secret],
  ['a short signature', body, 'sha256=abc', secret],
  ['the older SHA-1 format', body, signature.replace('sha256', 'sha1'), secret],
])('rejects %s', (_name, bytes, header, key) => {
  expect(isValidSignature(bytes, header, key)).toBe(false);
});
