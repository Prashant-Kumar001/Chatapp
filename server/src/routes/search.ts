import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { Conversation } from "../models/Conversation";
import { asyncHandler } from "../utils/errors";
import { fetchMessages } from "../utils/messages";
import { toMessageDTO } from "../utils/serializers";

const router = Router();
router.use(requireAuth);

const MAX_RESULTS = 30;
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const querySchema = z.object({
  q: z.string().trim().min(2, "Type at least 2 characters").max(100),
  // Limit the search to one chat (must be one I'm in).
  conversation: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .optional(),
});

// Search the text of messages in chats I'm part of, newest first. Deleted messages and system notices never match.
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const { q, conversation } = querySchema.parse(req.query);

    const mine = await Conversation.find({
      participants: me,
      ...(conversation ? { _id: conversation } : {}),
    } as never)
      .select("_id")
      .lean<{ _id: { toString(): string } }[]>();
    if (mine.length === 0) {
      res.json({ items: [], q });
      return;
    }

    const rows = await fetchMessages(
      {
        conversation: { $in: mine.map((c) => c._id.toString()) },
        deleted: false,
        system: { $ne: true },
        content: { $regex: escapeRegExp(q), $options: "i" },
      },
      -1,
      MAX_RESULTS,
    );
    res.json({
      q,
      items: rows.map((m) => ({
        conversationId: m.conversation.toString(),
        message: toMessageDTO(m),
      })),
    });
  }),
);

export default router;
