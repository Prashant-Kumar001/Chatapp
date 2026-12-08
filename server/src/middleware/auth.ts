import type { RequestHandler } from "express";
import { authenticate } from "../utils/authState";
import { HttpError } from "../utils/errors";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by `requireAuth`. */
      userId: string;
    }
  }
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) return next(new HttpError(401, "Authentication required"));

  authenticate(token)
    .then((userId) => {
      req.userId = userId;
      next();
    })
    .catch(() =>
      next(
        new HttpError(401, "Invalid or expired session, please sign in again"),
      ),
    );
};
