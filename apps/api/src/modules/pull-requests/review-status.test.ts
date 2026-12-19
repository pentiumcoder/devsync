import type { ReviewState } from '@devsync/shared';
import { expect, it } from 'vitest';
import { summarizeReviews } from './review-status.js';

const review = (reviewerLogin: string, state: ReviewState, minute: number) => ({
  reviewerLogin,
  state,
  submittedAt: new Date(Date.UTC(2026, 0, 1, 10, minute)),
});

it.each([
  ['no reviews', [], 'none'],
  ['only comments', [review('ana', 'commented', 1)], 'none'],
  ['an approval', [review('ana', 'approved', 1)], 'approved'],
  [
    'an approval followed by a comment',
    [review('ana', 'approved', 1), review('ana', 'commented', 2)],
    'approved',
  ],
  [
    'changes requested and later approved by the same person',
    [review('ana', 'changes_requested', 1), review('ana', 'approved', 2)],
    'approved',
  ],
  [
    'the same reviews listed in the wrong order',
    [review('ana', 'approved', 2), review('ana', 'changes_requested', 1)],
    'approved',
  ],
  [
    'one approval and one request for changes',
    [review('ana', 'changes_requested', 1), review('ben', 'approved', 2)],
    'changes_requested',
  ],
  ['a dismissed review', [review('ana', 'dismissed', 1)], 'none'],
] as const)('summarizes %s', (_name, reviews, expected) => {
  expect(summarizeReviews([...reviews])).toBe(expected);
});
