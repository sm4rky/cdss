import { z } from 'zod';

export const paginationQuerySchema = z.strictObject({
  page: z.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.number().int().min(1).max(100).default(10),
});
export type PaginationQuery = z.input<typeof paginationQuerySchema>;
export function paginatedSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    pageSize: z.number().int().min(1).max(100),
    totalPages: z.number().int().nonnegative(),
  });
}
