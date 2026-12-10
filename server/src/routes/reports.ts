import { Router } from "express";
import { z } from "zod";
import { config } from "../config";
import { requireAuth } from "../middleware/auth";
import { Conversation } from "../models/Conversation";
import { Message } from "../models/Message";
import { REPORT_REASONS, Report } from "../models/Report";
import { User } from "../models/User";
import { HttpError, asyncHandler, isObjectId, param } from "../utils/errors";

const router = Router();
router.use(requireAuth);

const objectId = z.string().refine(isObjectId, "Invalid id");

const createSchema = z.object({
  userId: objectId,
  messageId: objectId.optional(),
  reason: z.enum(REPORT_REASONS),
  details: z
    .string()
    .trim()
    .max(500, "Details can be at most 500 characters")
    .optional()
    .default(""),
});

// Anyone can report another person (optionally pointing at one of their messages in a chat we share).
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const body = createSchema.parse(req.body);
    if (body.userId === me)
      throw new HttpError(400, "You can't report yourself");
    const target = await User.exists({ _id: body.userId });
    if (!target) throw new HttpError(404, "That person no longer exists");

    let conversation: string | undefined;
    let messageText: string | undefined;
    if (body.messageId) {
      const msg = await Message.findById(body.messageId)
        .select("conversation sender content deleted system")
        .lean<{
          conversation: { toString(): string };
          sender: { toString(): string };
          content: string;
          system?: boolean;
        } | null>();
      if (!msg || msg.system || msg.sender.toString() !== body.userId)
        throw new HttpError(404, "That message wasn't found");
      // Reporters can only point at messages from chats they're in.
      const member = await Conversation.exists({
        _id: msg.conversation,
        participants: me,
      } as never);
      if (!member) throw new HttpError(404, "That message wasn't found");
      conversation = msg.conversation.toString();
      messageText = msg.content.slice(0, 1000);
    }

    // The same report twice is just noise.
    const dupe = await Report.exists({
      reporter: me,
      target: body.userId,
      message: body.messageId ?? null,
      status: "open",
    } as never);
    if (!dupe) {
      await Report.create({
        reporter: me,
        target: body.userId,
        reason: body.reason,
        details: body.details,
        conversation,
        message: body.messageId,
        messageText,
      });
    }
    res.status(201).json({ ok: true });
  }),
);

/* --------------------------- review queue (site admins) -------------------------- */

const requireSiteAdmin = asyncHandler(async (req, _res, next) => {
  const u = await User.findById(req.userId)
    .select("username")
    .lean<{ username: string } | null>();
  if (!u || !config.adminUsernames.includes(u.username.toLowerCase()))
    throw new HttpError(403, "Admins only");
  next();
});

interface ReportRow {
  _id: { toString(): string };
  reporter: {
    _id: { toString(): string };
    username: string;
    displayName: string;
  } | null;
  target: {
    _id: { toString(): string };
    username: string;
    displayName: string;
  } | null;
  reason: string;
  details: string;
  messageText?: string;
  status: string;
  note?: string;
  createdAt: Date;
}

router.get(
  "/",
  requireSiteAdmin,
  asyncHandler(async (req, res) => {
    const status = z
      .enum(["open", "actioned", "dismissed"])
      .catch("open")
      .parse(req.query.status);
    const rows = await Report.find({ status } as never)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("reporter target", "username displayName")
      .lean<ReportRow[]>();
    // How many reports each person has received in total, to spot repeat offenders at a glance.
    const targetIds = [
      ...new Set(rows.map((r) => r.target?._id.toString()).filter(Boolean)),
    ] as string[];
    const counts = new Map<string, number>();
    for (const id of targetIds)
      counts.set(id, await Report.countDocuments({ target: id } as never));

    res.json({
      items: rows.map((r) => ({
        id: r._id.toString(),
        reporter: r.reporter && {
          id: r.reporter._id.toString(),
          username: r.reporter.username,
          displayName: r.reporter.displayName,
        },
        target: r.target && {
          id: r.target._id.toString(),
          username: r.target.username,
          displayName: r.target.displayName,
          totalReports: counts.get(r.target._id.toString()) ?? 1,
        },
        reason: r.reason,
        details: r.details,
        messageText: r.messageText ?? null,
        status: r.status,
        note: r.note ?? "",
        createdAt: r.createdAt.toISOString(),
      })),
    });
  }),
);

router.patch(
  "/:id",
  requireSiteAdmin,
  asyncHandler(async (req, res) => {
    const { status, note } = z
      .object({
        status: z.enum(["open", "actioned", "dismissed"]),
        note: z.string().trim().max(500).optional(),
      })
      .parse(req.body);
    const report = await Report.findByIdAndUpdate(
      param(req.params.id),
      {
        $set: {
          status,
          note: note ?? "",
          reviewedBy: req.userId,
          reviewedAt: new Date(),
        },
      },
      { new: true },
    );
    if (!report) throw new HttpError(404, "Report not found");
    res.json({ ok: true });
  }),
);

export default router;
