import type { NextFunction, Request, Response } from "express";

import { AppError } from "../errors/AppError.js";

/**
 * ============================================================================
 * notFound: the answer for a URL that matches no route
 * ============================================================================
 * Before, this sent its own JSON ({ message: "Route not found" }), a DIFFERENT
 * shape from every other error. A frontend then needs special code just for
 * 404s. Now it hands an AppError to the error handler like everything else:
 *
 *   { success: false, error: { status: 404, message, code: "ROUTE_NOT_FOUND" } }
 *
 * The message does NOT repeat the path the visitor asked for. Echoing user
 * input back is how reflected-content bugs start.
 * ============================================================================
 */
const notFound = (_req: Request, _res: Response, next: NextFunction): void => {
  next(new AppError("Route not found", 404, "ROUTE_NOT_FOUND"));
};

export default notFound;