import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { Conversation } from "../models/Conversation";
import { Star } from "../models/Star";
import { asyncHandler } from "../utils/errors";
import { fetchMessages } from "../utils/messages";
import { toMessageDTO } from "../utils/serializers";

const router = Router();
router.use(requireAuth);

const MAX_STARRED = 300;

// Everything I starred, newest star first. Messages from chats I've since left are left out.
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const stars = await Star.find({ user: me } as never)
      .sort({ createdAt: -1 })
      .limit(MAX_STARRED)
      .lean<{ message: { toString(): string }; conversation: { toString(): string }; createdAt: Date }[]>();
    if (stars.length === 0) {
      res.json({ items: [] });
      return;
    }

    const convIds = [...new Set(stars.map((s) => s.conversation.toString()))];
    const mine = await Conversation.find({ _id: { $in: convIds }, participants: me } as never)
      .select("_id")
      .lean<{ _id: { toString(): string } }[]>();
    const allowed = new Set(mine.map((c) => c._id.toString()));

    const visible = stars.filter((s) => allowed.has(s.conversation.toString()));
    const rows = await fetchMessages(
      { _id: { $in: visible.map((s) => s.message.toString()) }, deleted: false },
      -1,
      MAX_STARRED,
    );
    const byId = new Map(rows.map((m) => [m._id.toString(), m]));
    const items = visible.flatMap((s) => {
      const m = byId.get(s.message.toString());
      return m
        ? [{ messageId: m._id.toString(), conversationId: s.conversation.toString(), starredAt: s.createdAt.toISOString(), message: toMessageDTO(m) }]
        : [];
    });
    res.json({ items });
  }),
);

export default router;
