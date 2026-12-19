import { z } from 'zod';
import { AppError } from './errors.js';

const cursorSchema = z.tuple([
  z.union([z.string(), z.number()]),
  z.string().regex(/^[0-9a-f]{24}$/),
]);

function decodeCursor(cursor: string): z.infer<typeof cursorSchema> {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch {
    throw new AppError(400, 'VALIDATION_FAILED', 'The page cursor is not valid.');
  }
}

function encodeCursor(value: Date | string, id: string): string {
  const key = value instanceof Date ? value.getTime() : value;
  return Buffer.from(JSON.stringify([key, id])).toString('base64url');
}

/**
 * Continues a sorted list after the last item seen. The ID separates items whose
 * sort value is equal, so none are skipped or repeated between pages.
 */
export function afterCursor(field: string, order: 'newest' | 'alphabetical', cursor?: string) {
  if (!cursor) return {};
  const [key, id] = decodeCursor(cursor);
  const value = order === 'newest' ? new Date(key) : String(key);
  const operator = order === 'newest' ? '$lt' : '$gt';
  return {
    $or: [{ [field]: { [operator]: value } }, { [field]: value, _id: { [operator]: id } }],
  };
}

/** Expects one record more than the limit, which shows whether another page exists. */
export function toSortedPage<Item extends { _id: { toString: () => string } }>(
  records: Item[],
  limit: number,
  sortValue: (item: Item) => Date | string,
) {
  const items = records.slice(0, limit);
  const last = items.at(-1);
  const hasMore = records.length > limit && last !== undefined;
  return { items, nextCursor: hasMore ? encodeCursor(sortValue(last), last._id.toString()) : null };
}
