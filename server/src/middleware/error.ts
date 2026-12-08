import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../utils/errors";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res
      .status(400)
      .json({ message: err.issues[0]?.message ?? "Invalid input" });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ message: err.message });
    return;
  }
  // Upload too large (multer)
  if ((err as { code?: string } | null)?.code === "LIMIT_FILE_SIZE") {
    res.status(413).json({ message: "That file is too large" });
    return;
  }
  // Mongo duplicate key (e.g. username race condition)
  if (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: number }).code === 11000
  ) {
    res.status(409).json({ message: "That value is already taken" });
    return;
  }
  // Malformed JSON body
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ message: "Malformed JSON" });
    return;
  }
  console.error(err);
  res.status(500).json({ message: "Something went wrong on our side" });
};
