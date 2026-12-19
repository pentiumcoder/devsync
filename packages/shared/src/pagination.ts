import { z } from 'zod';

export const idSchema = z.string().regex(/^[0-9a-f]{24}$/);

const limitSchema = z.coerce.number().int().min(1).max(100).default(50);

/** Page by passing the previous `nextCursor`. It is null on the last page. */
export const pageQuerySchema = z.object({ cursor: idSchema.optional(), limit: limitSchema });

/** The same, for lists that are not in order of creation. The cursor is opaque. */
export const sortedPageQuerySchema = z.object({
  cursor: z.string().max(500).optional(),
  limit: limitSchema,
});

export type PageQuery = z.infer<typeof pageQuerySchema>;
export type SortedPageQuery = z.infer<typeof sortedPageQuerySchema>;
