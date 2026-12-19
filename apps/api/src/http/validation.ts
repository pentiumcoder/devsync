import { Types } from 'mongoose';
import type { z } from 'zod';
import { AppError, notFound } from './errors.js';

export function parseInput<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): z.infer<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  throw new AppError(
    400,
    'VALIDATION_FAILED',
    'Some of the information provided is not valid.',
    result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
  );
}

/** A malformed ID cannot match anything, so it gets the same answer as an unknown one. */
export function parseId(value: unknown): Types.ObjectId {
  if (typeof value !== 'string' || !/^[0-9a-f]{24}$/i.test(value)) throw notFound();
  return new Types.ObjectId(value);
}
