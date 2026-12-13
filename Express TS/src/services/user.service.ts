import * as userRepository from "../repositories/user.repository.js";
import type { User } from "../types/User.js";
import { AppError } from "../errors/AppError.js";
import { logger } from "../utils/logger.js";

export const getUsers = async (): Promise<User[]> => {
  return userRepository.findAll();
};

export const getUserById = async (id: string): Promise<User> => {
  const user = await userRepository.findById(id);

  if (!user) {
    throw new AppError("User not found", 404, "USER_NOT_FOUND");
  }

  return user;
};

/**
 * Delete a user (admin only; the route already checked the role).
 *
 * actingUserId is the admin making the request. It comes from the login token,
 * NEVER from the request body.
 *
 * Why an admin can't delete their own account here: if they were the last
 * admin, nobody could manage users anymore. (Another admin can still delete
 * them, as long as that other admin exists.)
 *
 * Known gap: two admins deleting each other at the very same instant could both
 * succeed. It needs a database lock to prevent, and is listed in SECURITY.md.
 */
export const deleteUser = async (
  id: string,
  actingUserId: string
): Promise<User> => {
  if (id === actingUserId) {
    throw new AppError("You cannot delete your own account", 400, "CANNOT_DELETE_SELF");
  }

  const user = await userRepository.deleteById(id);

  if (!user) {
    throw new AppError("User not found", 404, "USER_NOT_FOUND");
  }

  // An audit trail: WHO did WHAT to WHOM. IDs only, never emails.
  logger.warn({ event: "admin.user_deleted", actingUserId, targetUserId: id }, "User deleted by an admin");

  return user;
};