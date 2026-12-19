import type { ReviewStatus } from '@devsync/shared';
import type { ReviewRecord } from './review.model.js';

type Review = Pick<ReviewRecord, 'reviewerLogin' | 'state' | 'submittedAt'>;

/** See reviewStatusSchema for the definition. Comments do not change a reviewer's decision. */
export function summarizeReviews(reviews: Review[]): ReviewStatus {
  const decisions = new Map<string, Review>();
  for (const review of reviews) {
    if (review.state === 'commented') continue;
    const previous = decisions.get(review.reviewerLogin);
    if (!previous || previous.submittedAt <= review.submittedAt) {
      decisions.set(review.reviewerLogin, review);
    }
  }
  const states = [...decisions.values()].map((review) => review.state);
  if (states.includes('changes_requested')) return 'changes_requested';
  return states.includes('approved') ? 'approved' : 'none';
}
