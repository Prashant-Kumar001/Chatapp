import jwt, { type SignOptions } from "jsonwebtoken";
import { config } from "../config";

/** `tokenVersion` lets us revoke every older token at once (password change/reset, account deletion). */
export function signToken(userId: string, tokenVersion = 0): string {
  return jwt.sign({ sub: userId, tv: tokenVersion }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as SignOptions["expiresIn"],
  });
}

/** Returns who the token belongs to (and its version) or throws if it is invalid/expired. */
export function verifyToken(token: string): {
  userId: string;
  tokenVersion: number;
} {
  const payload = jwt.verify(token, config.jwtSecret);
  if (typeof payload === "string" || typeof payload.sub !== "string") {
    throw new Error("Invalid token payload");
  }
  // Tokens issued before versioning existed have no "tv": they count as version 0.
  return {
    userId: payload.sub,
    tokenVersion: typeof payload.tv === "number" ? payload.tv : 0,
  };
}
