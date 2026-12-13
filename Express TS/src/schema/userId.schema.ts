import { z } from "zod";

// For routes like /api/users/:id. A malformed id is rejected here, with a 400,
// BEFORE it reaches the database (where it would be a PostgreSQL error).
export const UserIdSchema = z.object({
  id: z.string().uuid("Invalid user ID"),
});