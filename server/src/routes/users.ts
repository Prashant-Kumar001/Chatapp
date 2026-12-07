import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { User } from "../models/User";
import type { UserLean } from "../types";
import { HttpError, asyncHandler, escapeRegex } from "../utils/errors";
import { toUserDTO } from "../utils/serializers";

const router = Router();
const privacySchema = z.object({ isPrivate: z.boolean() });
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

// Switch the private-account setting on or off.
router.patch(
  "/me",
  asyncHandler(async (req, res) => {
    const { isPrivate } = privacySchema.parse(req.body);
    await User.updateOne({ _id: req.userId }, { isPrivate });
    const user = await User.findById(req.userId).lean<UserLean>();
    if (!user) throw new HttpError(401, "Account no longer exists");
    res.json({ user: toUserDTO(user) });
  }),
);

export default router;
