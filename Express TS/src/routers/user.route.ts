import { Router } from "express";
import {  getUsers, getUserById, getCurrentUser, deleteUser } from '../controllers/user.controller'
import { authMiddleware } from "../middleware/authMiddleware.js";
import { requireRole } from "../middleware/requireRole";

// Middleware
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../middleware/asyncHandler.js";

// Schema
import { CreateUserSchema } from "../schema/user.schema.js";
import { UserIdSchema } from "../schema/userId.schema.js";


const router = Router();

// GET
router.get(
  '/me', 
  authMiddleware, 
  asyncHandler(getCurrentUser)
);

router.get(
  '/',
  authMiddleware,
  requireRole('admin'),
  asyncHandler(getUsers)
);

router.get(
  '/:id',
  authMiddleware,
  requireRole('admin'),
  validate(UserIdSchema, "params"),
  asyncHandler(getUserById)
);

// DELETE
router.delete(
  '/:id',
  authMiddleware,
  requireRole('admin'),
  validate(UserIdSchema, "params"),
  asyncHandler(deleteUser)
);



export default router;