import type { Types } from 'mongoose';

/** Expects one record more than the limit, which shows whether another page exists. */
export function toPage<Item extends { _id: Types.ObjectId }>(records: Item[], limit: number) {
  const items = records.slice(0, limit);
  const last = items.at(-1);
  return { items, nextCursor: records.length > limit && last ? last._id.toString() : null };
}
