import { User } from "../models/User";
import { verifyToken } from "./token";

interface State {
  tokenVersion: number;
  deleted: boolean;
  expires: number;
}

// A short cache keeps authentication from costing a database read on every single request.
const TTL_MS = 15_000;
const cache = new Map<string, State>();

export function forgetAuthState(userId: string) {
  cache.delete(userId);
}

/** Verifies the token and that it was not revoked or its account deleted. Throws when it is not valid. */
export async function authenticate(token: string): Promise<string> {
  const { userId, tokenVersion } = verifyToken(token);

  let state = cache.get(userId);
  if (!state || state.expires < Date.now()) {
    const u = await User.findById(userId).select("tokenVersion deleted").lean<{ tokenVersion?: number; deleted?: boolean }>();
    if (!u) throw new Error("Account no longer exists");
    state = { tokenVersion: u.tokenVersion ?? 0, deleted: Boolean(u.deleted), expires: Date.now() + TTL_MS };
    cache.set(userId, state);
  }
  if (state.deleted || state.tokenVersion !== tokenVersion) throw new Error("Session revoked");
  return userId;
}
