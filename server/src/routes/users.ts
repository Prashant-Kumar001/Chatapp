import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { User } from "../models/User";
import type { UserLean } from "../types";
import { asyncHandler, escapeRegex } from "../utils/errors";
import { toUserDTO } from "../utils/serializers";

const router = Router();
router.use(requireAuth);

// Search people to start a chat with (everyone except yourself).
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 40) : "";
    const rx = q ? new RegExp(escapeRegex(q), "i") : null;

    const users = await User.find(
      rx
        ? { _id: { $ne: req.userId }, $or: [{ username: rx }, { displayName: rx }] }
        : { _id: { $ne: req.userId } },
    )
      .sort({ displayName: 1 })
      .limit(20)
      .lean<UserLean[]>();

    res.json(users.map(toUserDTO));
  }),
);

export default router;
