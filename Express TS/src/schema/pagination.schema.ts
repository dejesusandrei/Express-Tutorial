import { z } from "zod";

/**
 * ============================================================================
 * PAGINATION: how many rows a client may ask for
 * ============================================================================
 * Query values always arrive as TEXT ("5"). coerce turns them into numbers.
 *
 * Two limits protect the database and the server:
 *
 *  limit  1..100   Without a maximum, ?limit=1000000 makes ONE request load a
 *                  million rows into memory and into the response.
 *
 *  page   1..10000 The query uses OFFSET = (page - 1) * limit. PostgreSQL reads
 *                  and throws away every skipped row, so a huge page is slow,
 *                  and a gigantic number overflows. With these caps the largest
 *                  offset is 999,900.
 *
 * Out-of-range values are REJECTED with a 400, not silently changed, so a
 * mistake in the frontend shows up immediately.
 *
 * (Later, for very long lists, "keyset pagination" is faster than OFFSET.)
 * ============================================================================
 */
export const MAX_LIMIT = 100;
export const MAX_PAGE = 10_000;

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(10),
});

export type PaginationQuery = z.infer<typeof paginationSchema>;