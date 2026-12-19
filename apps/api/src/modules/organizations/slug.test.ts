import { expect, it } from 'vitest';
import { slugify } from './slug.js';

it.each([
  ['Acme Labs', 'acme-labs'],
  ['  Café & Crème!  ', 'cafe-creme'],
  ['देवसिंक', 'org'],
  ['a'.repeat(60), 'a'.repeat(40)],
  [`${'a'.repeat(39)} b`, 'a'.repeat(39)],
])('turns %j into %j', (name, slug) => {
  expect(slugify(name)).toBe(slug);
});
