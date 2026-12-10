import { randomBytes } from "node:crypto";
import { Router } from "express";
import { Types } from "mongoose";
import multer from "multer";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { Conversation } from "../models/Conversation";
import { Message } from "../models/Message";
import { Upload } from "../models/Upload";
import { User } from "../models/User";
import { emitToUsers } from "../socket/io";
import { config } from "../config";
import { removeFile, saveFile } from "../storage";
import { IMAGE_TYPES } from "./uploads";
import { releaseUploads } from "../utils/uploads";
import { Star } from "../models/Star";
import type { ConversationLean, ConversationMembers, UserLean } from "../types";
import {
  INTRO_MAX_CHARS,
  PINNED_POPULATE,
  USER_FIELDS,
  assertCanAddToGroup,
  assertDirectChatOpen,
  blockedIdsOf,
  emitPins,
  assertMember,
  buildConversationDTO,
  emitConversationPatch,
  emitConversationStatus,
  emitSelfUpdated,
  getUnreadCounts,
  getUnreadMentionCounts,
  isGroupAdmin,
  nextOwner,
} from "../utils/conversations";
import { pushNewMessage } from "../utils/push";
import {
  HttpError,
  asyncHandler,
  escapeRegex,
  isObjectId,
  param,
} from "../utils/errors";
import {
  displayNameOf,
  fetchMessages,
  loadMessageDTO,
  postSystemMessage,
} from "../utils/messages";
import {
  toConversationDTO,
  toMessageDTO,
  toSelfDTO,
} from "../utils/serializers";

const router = Router();
router.use(requireAuth);

const objectId = z.string().refine(isObjectId, "Invalid id");
const ids = (conv: Pick<ConversationMembers, "participants">) =>
  conv.participants.map(String);

const directSchema = z.object({ userId: objectId });
const groupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Group name is required")
    .max(60, "Group name is too long"),
  participantIds: z
    .array(objectId)
    .min(2, "Pick at least 2 other people for a group")
    .max(50, "Groups are limited to 50 people"),
});
const sendSchema = z
  .object({
    content: z.string().trim().max(4000, "Message is too long").default(""),
    replyTo: objectId.nullish(),
    attachmentId: objectId.nullish(),
  })
  .refine(
    (v) => v.content.length > 0 || !!v.attachmentId,
    "Message cannot be empty",
  );
const editSchema = z.object({
  content: z.string().trim().max(4000, "Message is too long"),
});
const emojiSchema = z.object({
  emoji: z
    .string()
    .trim()
    .min(1)
    .max(16)
    .refine((v) => /\p{Extended_Pictographic}/u.test(v), "That isn't an emoji"),
});

const groupAvatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxAvatarBytes, files: 1 },
});

const MAX_DISTINCT_REACTIONS = 12;
const MAX_GROUP_SIZE = 50;

/** Group-only actions that need the caller to be the admin. */
function assertGroupAdmin(conv: ConversationMembers, userId: string) {
  if (!conv.isGroup) throw new HttpError(400, "This only works in group chats");
  if (!isGroupAdmin(conv, userId))
    throw new HttpError(403, "Only group admins can do that");
}

/* -------------------------------- messages -------------------------------- */

const MENTION_RE = /(?:^|[^a-z0-9_])@([a-z0-9_]{1,30})/gi;
const MAX_MENTIONS = 20;

/** `@username` tokens that name another member of this group. Everything else stays plain text. */
async function resolveMentions(
  conv: ConversationMembers,
  content: string,
  senderId: string,
): Promise<Types.ObjectId[]> {
  if (!conv.isGroup || !content.includes("@")) return [];
  const names = new Set(
    [...content.matchAll(MENTION_RE)].map((m) => m[1]!.toLowerCase()),
  );
  if (names.size === 0) return [];
  const users = await User.find({
    _id: { $in: ids(conv) },
    username: { $in: [...names] },
  } as never)
    .select("_id")
    .lean<{ _id: Types.ObjectId }[]>();
  return users
    .map((u) => u._id)
    .filter((id) => id.toString() !== senderId)
    .slice(0, MAX_MENTIONS);
}

interface NewMessage {
  content: string;
  replyTo?: string | null;
  attachment?: Record<string, unknown>;
  forwarded?: boolean;
  mentions?: Types.ObjectId[];
}

/** Stores a message, makes it the chat's latest and pushes it to every member. */
async function postMessage(
  conv: ConversationMembers,
  me: string,
  data: NewMessage,
) {
  const created = await Message.create({
    conversation: conv._id,
    sender: me,
    content: data.content,
    readBy: [me],
    replyTo: data.replyTo ?? null,
    forwarded: Boolean(data.forwarded),
    mentions: data.mentions ?? [],
    ...(data.attachment ? { attachment: data.attachment } : {}),
  });
  await Conversation.updateOne({ _id: conv._id }, { lastMessage: created._id });
  const dto = await loadMessageDTO(created._id);
  // Everyone (including the sender's other tabs) gets it in real time.
  emitToUsers(ids(conv), "message:new", dto);
  // People who aren't connected get a push notification (if the server has push configured).
  if (dto)
    void pushNewMessage(conv, me, {
      conversation: conv._id.toString(),
      senderName: dto.senderName,
      content: data.content,
      attachment: dto.attachment,
      mentions: dto.mentions,
    }).catch((err) =>
      console.error("[push]", err instanceof Error ? err.message : err),
    );
  return dto;
}

/* ------------------------------ conversations ----------------------------- */

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const convs = await Conversation.find({
      participants: me,
      // Hide empty 1:1 chats somebody else opened until the first message arrives.
      // Declined requests stay listed (under Requests) so the person who declined can still accept them.
      $or: [
        { isGroup: true },
        { lastMessage: { $ne: null } },
        { createdBy: me },
      ],
    })
      .sort({ updatedAt: -1 })
      .populate("participants", USER_FIELDS)
      .populate(PINNED_POPULATE)
      .populate({
        path: "lastMessage",
        populate: { path: "sender", select: "displayName" },
      })
      .lean<ConversationLean[]>();

    const convIds = convs.map((c) => c._id);
    const [unread, blocked, mentions] = await Promise.all([
      getUnreadCounts(me, convIds),
      blockedIdsOf(me),
      getUnreadMentionCounts(me, convIds),
    ]);
    res.json(
      convs.map((c) =>
        toConversationDTO(
          c,
          unread.get(c._id.toString()) ?? 0,
          me,
          blocked,
          mentions.get(c._id.toString()) ?? 0,
        ),
      ),
    );
  }),
);

// Start (or reopen) a 1:1 chat with { userId }, or create a group with { name, participantIds }.
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const me = req.userId;

    if (typeof req.body?.userId === "string") {
      const { userId: other } = directSchema.parse(req.body);
      if (other === me)
        throw new HttpError(400, "You can't start a chat with yourself");
      const [target, mineDoc] = await Promise.all([
        User.findById(other)
          .select("isPrivate blocked deleted")
          .lean<{
            isPrivate?: boolean;
            blocked?: unknown[];
            deleted?: boolean;
          }>(),
        User.findById(me).select("blocked").lean<{ blocked?: unknown[] }>(),
      ]);
      if (!target || target.deleted) throw new HttpError(404, "User not found");
      if (
        (target.blocked ?? []).some((b) => String(b) === me) ||
        (mineDoc?.blocked ?? []).some((b) => String(b) === other)
      ) {
        throw new HttpError(403, "You can't message this person");
      }

      const directKey = [me, other].sort().join(":");
      let conv = await Conversation.findOne({ directKey });
      if (!conv) {
        try {
          conv = await Conversation.create({
            isGroup: false,
            participants: [me, other],
            createdBy: me,
            directKey,
            // First contact with a private account is a request; messaging first as a private user, or
            // messaging a public account, needs no approval.
            ...(target.isPrivate ? { status: "pending", requester: me } : {}),
          });
        } catch (err) {
          // Two people clicking "message" at the same moment: fall back to the winner.
          if ((err as { code?: number }).code !== 11000) throw err;
          conv = await Conversation.findOne({ directKey });
        }
      }
      if (!conv) throw new HttpError(500, "Could not create the conversation");

      res.json(await buildConversationDTO(conv.id, me));
      return;
    }

    const { name, participantIds } = groupSchema.parse(req.body);
    const members = [...new Set([me, ...participantIds])];
    if (
      (await User.countDocuments({ _id: { $in: members } })) !== members.length
    ) {
      throw new HttpError(400, "One or more selected users do not exist");
    }

    await assertCanAddToGroup(me, members);
    const conv = await Conversation.create({
      isGroup: true,
      name,
      participants: members,
      admin: me,
      createdBy: me,
    });

    const dto = await buildConversationDTO(conv.id, me);
    emitToUsers(members, "conversation:new", dto, me);
    res.status(201).json(dto);
  }),
);

/* ------------------------------- invite links ------------------------------ */

const newInviteCode = () => randomBytes(16).toString("base64url");

async function findByInvite(code: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(code))
    throw new HttpError(404, "This invite link is invalid or was reset");
  const conv = await Conversation.findOne({
    inviteCode: code,
    isGroup: true,
  } as never)
    .select(
      "participants isGroup admin admins name description avatarUrl inviteCode",
    )
    .lean<
      | (ConversationMembers & {
          name?: string;
          description?: string;
          avatarUrl?: string;
        })
      | null
    >();
  if (!conv)
    throw new HttpError(404, "This invite link is invalid or was reset");
  return conv;
}

// What the person sees before they join. Reveals only the group's public face, never its messages or members.
router.get(
  "/invite/:code",
  asyncHandler(async (req, res) => {
    const conv = await findByInvite(param(req.params.code));
    const member = ids(conv).includes(req.userId);
    res.json({
      conversationId: member ? conv._id.toString() : undefined,
      name: conv.name,
      description: conv.description ?? "",
      avatarUrl: conv.avatarUrl,
      memberCount: conv.participants.length,
      alreadyMember: member,
      full: conv.participants.length >= MAX_GROUP_SIZE,
    });
  }),
);

router.post(
  "/invite/:code/join",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await findByInvite(param(req.params.code));
    const members = ids(conv);
    if (members.includes(me)) {
      res.json(await buildConversationDTO(conv._id.toString(), me));
      return;
    }
    if (members.length >= MAX_GROUP_SIZE)
      throw new HttpError(400, `This group is full (${MAX_GROUP_SIZE} people)`);

    await Conversation.updateOne(
      { _id: conv._id },
      { $addToSet: { participants: me } },
    );
    await postSystemMessage(conv._id, me, "joined using the invite link", [
      ...members,
      me,
    ]);
    emitToUsers(
      [me],
      "conversation:new",
      await buildConversationDTO(conv._id.toString(), me),
    );
    await emitConversationPatch(conv._id.toString(), members);
    res.json(await buildConversationDTO(conv._id.toString(), me));
  }),
);

// Admins create the link (or reset it, which kills the old one) and can switch it off.
router.post(
  "/:id/invite",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    assertGroupAdmin(conv, me);
    await Conversation.updateOne(
      { _id: conv._id },
      { $set: { inviteCode: newInviteCode() } },
    );
    res.json(await buildConversationDTO(conv._id.toString(), me));
  }),
);

router.delete(
  "/:id/invite",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    assertGroupAdmin(conv, me);
    await Conversation.updateOne(
      { _id: conv._id },
      { $unset: { inviteCode: 1 } },
    );
    res.json(await buildConversationDTO(conv._id.toString(), me));
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    await assertMember(param(req.params.id), req.userId);
    res.json(await buildConversationDTO(param(req.params.id), req.userId));
  }),
);

/* ----------------------------- group management ---------------------------- */

const groupEditSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Group name is required")
      .max(60, "Group name is too long")
      .optional(),
    description: z
      .string()
      .trim()
      .max(200, "Description can be at most 200 characters")
      .optional(),
    onlyAdminsMessage: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });

// Admin edits the group's name, description, or whether only admins may send messages.
router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    assertGroupAdmin(conv, me);
    const body = groupEditSchema.parse(req.body);
    const current = await Conversation.findById(conv._id)
      .select("name description onlyAdminsMessage")
      .lean<{
        name?: string;
        description?: string;
        onlyAdminsMessage?: boolean;
      }>();

    const set: Record<string, unknown> = {};
    const notices: string[] = [];
    if (body.name !== undefined && body.name !== current?.name) {
      set.name = body.name;
      notices.push(`renamed the group to “${body.name}”`);
    }
    if (
      body.description !== undefined &&
      body.description !== (current?.description ?? "")
    ) {
      set.description = body.description;
      notices.push(
        body.description
          ? "changed the group description"
          : "removed the group description",
      );
    }
    if (
      body.onlyAdminsMessage !== undefined &&
      body.onlyAdminsMessage !== Boolean(current?.onlyAdminsMessage)
    ) {
      set.onlyAdminsMessage = body.onlyAdminsMessage;
      notices.push(
        body.onlyAdminsMessage
          ? "made this group admin-only: only admins can send messages"
          : "allowed everyone to send messages",
      );
    }

    if (notices.length > 0) {
      await Conversation.updateOne({ _id: conv._id }, { $set: set });
      await emitConversationPatch(conv._id.toString(), ids(conv));
      for (const text of notices)
        await postSystemMessage(conv._id, me, text, ids(conv));
    }
    res.json(await buildConversationDTO(conv._id.toString(), me));
  }),
);

const MAX_EXTRA_ADMINS = 5;

// Any admin can promote a member.
router.post(
  "/:id/admins/:userId",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    assertGroupAdmin(conv, me);
    const target = param(req.params.userId);
    if (!isObjectId(target) || !ids(conv).includes(target))
      throw new HttpError(404, "That person isn't in this group");
    if (isGroupAdmin(conv, target))
      throw new HttpError(400, "They're already an admin");
    if ((conv.admins ?? []).length >= MAX_EXTRA_ADMINS) {
      throw new HttpError(
        400,
        `A group can have up to ${MAX_EXTRA_ADMINS} admins besides its owner`,
      );
    }
    await Conversation.updateOne(
      { _id: conv._id },
      { $addToSet: { admins: target } },
    );
    await emitConversationPatch(conv._id.toString(), ids(conv));
    await postSystemMessage(
      conv._id,
      me,
      `made ${await displayNameOf(target)} an admin`,
      ids(conv),
    );
    res.json(await buildConversationDTO(conv._id.toString(), me));
  }),
);

// The owner can demote anyone; any other admin can only step down themselves.
router.delete(
  "/:id/admins/:userId",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    assertGroupAdmin(conv, me);
    const target = param(req.params.userId);
    if (conv.admin?.toString() === target)
      throw new HttpError(400, "The group owner always stays an admin");
    if (!(conv.admins ?? []).some((a) => a.toString() === target))
      throw new HttpError(400, "They aren't an admin");
    if (target !== me && conv.admin?.toString() !== me)
      throw new HttpError(403, "Only the group owner can remove another admin");
    await Conversation.updateOne(
      { _id: conv._id },
      { $pull: { admins: target } },
    );
    await emitConversationPatch(conv._id.toString(), ids(conv));
    await postSystemMessage(
      conv._id,
      me,
      target === me
        ? "stepped down as admin"
        : `removed ${await displayNameOf(target)} as admin`,
      ids(conv),
    );
    res.json(await buildConversationDTO(conv._id.toString(), me));
  }),
);

router.post(
  "/:id/avatar",
  groupAvatarUpload.single("file"),
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    assertGroupAdmin(conv, me);
    const file = req.file;
    if (!file) throw new HttpError(400, "No image uploaded");
    const image = IMAGE_TYPES.find((t) => t.test(file.buffer));
    if (!image)
      throw new HttpError(400, "Please choose a PNG, JPEG, GIF or WebP image");

    const stored = await saveFile({
      buffer: file.buffer,
      ext: image.ext,
      isImage: true,
      folder: "group-avatars",
    });
    await Conversation.updateOne(
      { _id: conv._id },
      {
        avatarUrl: stored.url,
        avatarRef: {
          storage: stored.storage,
          filename: stored.filename,
          resourceType: stored.resourceType,
        },
      },
    );
    if (conv.avatarRef) void removeFile(conv.avatarRef);

    await emitConversationPatch(conv._id.toString(), ids(conv));
    await postSystemMessage(conv._id, me, "changed the group photo", ids(conv));
    res.json(await buildConversationDTO(conv._id.toString(), me));
  }),
);

router.delete(
  "/:id/avatar",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    assertGroupAdmin(conv, me);
    if (conv.avatarRef) {
      await Conversation.updateOne(
        { _id: conv._id },
        { $unset: { avatarUrl: 1, avatarRef: 1 } },
      );
      void removeFile(conv.avatarRef);
      await emitConversationPatch(conv._id.toString(), ids(conv));
      await postSystemMessage(
        conv._id,
        me,
        "removed the group photo",
        ids(conv),
      );
    }
    res.json(await buildConversationDTO(conv._id.toString(), me));
  }),
);

router.post(
  "/:id/members",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    assertGroupAdmin(conv, me);
    const { userIds } = z
      .object({
        userIds: z
          .array(objectId)
          .min(1, "Pick at least one person")
          .max(MAX_GROUP_SIZE),
      })
      .parse(req.body);

    const existing = new Set(ids(conv));
    const toAdd = [...new Set(userIds)].filter((id) => !existing.has(id));
    if (toAdd.length === 0)
      throw new HttpError(400, "They're already in this group");
    if (existing.size + toAdd.length > MAX_GROUP_SIZE) {
      throw new HttpError(
        400,
        `Groups are limited to ${MAX_GROUP_SIZE} people`,
      );
    }

    await assertCanAddToGroup(me, toAdd);
    const users = await User.find({ _id: { $in: toAdd } })
      .select("displayName")
      .lean<{ _id: { toString(): string }; displayName: string }[]>();
    if (users.length !== toAdd.length)
      throw new HttpError(400, "One or more selected users do not exist");

    await Conversation.updateOne(
      { _id: conv._id },
      { $addToSet: { participants: { $each: toAdd } } },
    );
    const everyone = [...existing, ...toAdd];

    await postSystemMessage(
      conv._id,
      me,
      `added ${users.map((u) => u.displayName).join(", ")}`,
      everyone,
    );
    // Newcomers get the whole conversation; existing members just the new member list.
    for (const id of toAdd)
      emitToUsers(
        [id],
        "conversation:new",
        await buildConversationDTO(conv._id.toString(), id),
      );
    await emitConversationPatch(conv._id.toString(), [...existing]);

    res.json(await buildConversationDTO(conv._id.toString(), me));
  }),
);

// Admin removes someone, or anyone leaves by removing themselves.
router.delete(
  "/:id/members/:userId",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    const target = param(req.params.userId);
    if (!conv.isGroup)
      throw new HttpError(400, "This only works in group chats");
    if (!isObjectId(target) || !ids(conv).includes(target))
      throw new HttpError(404, "That person isn't in this group");
    if (target !== me) {
      assertGroupAdmin(conv, me);
      // The owner can't be removed, and only the owner can remove another admin (demote them first otherwise).
      if (conv.admin?.toString() === target)
        throw new HttpError(403, "The group owner can't be removed");
      if (isGroupAdmin(conv, target) && conv.admin?.toString() !== me) {
        throw new HttpError(403, "Only the group owner can remove an admin");
      }
    }

    const remaining = ids(conv).filter((id) => id !== target);
    const targetName = target === me ? "" : await displayNameOf(target);

    if (remaining.length === 0) {
      // Last one out: nothing left worth keeping.
      await cleanupConversation(conv._id.toString());
      emitToUsers([me], "conversation:removed", { id: conv._id.toString() });
      res.json({ ok: true });
      return;
    }

    const update: Record<string, unknown> = {
      $pull: { participants: target, admins: target },
    };
    let heir: string | undefined;
    if (conv.admin?.toString() === target) {
      // Hand over the keys: the longest-serving admin, otherwise the longest-standing member.
      heir = nextOwner(conv, target);
      update.$set = { admin: heir };
    }
    await Conversation.updateOne({ _id: conv._id }, update);
    // The heir is owner now, not an extra admin (separate update: `$pull` with `$in` isn't portable).
    if (heir)
      await Conversation.updateOne(
        { _id: conv._id },
        { $pull: { admins: heir } },
      );

    await postSystemMessage(
      conv._id,
      me,
      target === me ? "left the group" : `removed ${targetName}`,
      remaining,
    );
    if (heir)
      await postSystemMessage(
        conv._id,
        me,
        `made ${await displayNameOf(heir)} the group owner`,
        remaining,
      );
    emitToUsers([target], "conversation:removed", { id: conv._id.toString() });
    await emitConversationPatch(conv._id.toString(), remaining);
    res.json({ ok: true });
  }),
);

type StoredDoc = {
  storage?: "local" | "cloudinary";
  filename: string;
  resourceType?: "image" | "raw";
};

async function cleanupConversation(conversationId: string) {
  const uploads = await Message.find({
    conversation: conversationId,
    "attachment.upload": { $exists: true },
  })
    .select("attachment")
    .lean<{ attachment?: { upload: unknown } }[]>();
  const uploadIds = uploads.flatMap((m) =>
    m.attachment ? [m.attachment.upload] : [],
  );
  if (uploadIds.length) {
    const docs = await Upload.find({ _id: { $in: uploadIds } }).lean<
      (StoredDoc & { _id: unknown })[]
    >();
    await releaseUploads(docs);
  }
  const photo = await Conversation.findById(conversationId)
    .select("avatarRef")
    .lean<{ avatarRef?: StoredDoc }>();
  if (photo?.avatarRef) void removeFile(photo.avatarRef);
  await Message.deleteMany({ conversation: conversationId });
  await Conversation.deleteOne({ _id: conversationId });
}

/* -------------------------------- messages -------------------------------- */

/**
 * Newest-first pages by default (`before`), a window around one message (`around`, for search
 * results and quoted replies) and forward paging (`after`). Always returned oldest → newest.
 */
router.get(
  "/:id/messages",
  asyncHandler(async (req, res) => {
    const conv = await assertMember(param(req.params.id), req.userId);
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
    const q = req.query;
    const around = isObjectId(q.around) ? q.around : undefined;
    const after = isObjectId(q.after) ? q.after : undefined;
    const before = isObjectId(q.before) ? q.before : undefined;

    if (around) {
      if (!(await Message.exists({ _id: around, conversation: conv._id }))) {
        throw new HttpError(404, "Message not found");
      }
      const half = Math.ceil(limit / 2);
      const [older, newer] = await Promise.all([
        fetchMessages(
          { conversation: conv._id, _id: { $lte: around } },
          -1,
          half + 1,
        ),
        fetchMessages(
          { conversation: conv._id, _id: { $gt: around } },
          1,
          half + 1,
        ),
      ]);
      res.json({
        messages: [
          ...older.slice(0, half).reverse(),
          ...newer.slice(0, half),
        ].map(toMessageDTO),
        hasMore: older.length > half,
        hasNewer: newer.length > half,
      });
      return;
    }

    if (after) {
      const rows = await fetchMessages(
        { conversation: conv._id, _id: { $gt: after } },
        1,
        limit + 1,
      );
      res.json({
        messages: rows.slice(0, limit).map(toMessageDTO),
        hasMore: true,
        hasNewer: rows.length > limit,
      });
      return;
    }

    const rows = await fetchMessages(
      { conversation: conv._id, ...(before ? { _id: { $lt: before } } : {}) },
      -1,
      limit + 1,
    );
    res.json({
      messages: rows.slice(0, limit).reverse().map(toMessageDTO),
      hasMore: rows.length > limit,
      hasNewer: false,
    });
  }),
);

router.get(
  "/:id/search",
  asyncHandler(async (req, res) => {
    const conv = await assertMember(param(req.params.id), req.userId);
    const q =
      typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    if (q.length < 2) {
      res.json([]);
      return;
    }
    const rows = await fetchMessages(
      {
        conversation: conv._id,
        deleted: false,
        system: { $ne: true },
        content: new RegExp(escapeRegex(q), "i"),
      },
      -1,
      30,
    );
    res.json(rows.map(toMessageDTO));
  }),
);

// Shared images and files, newest first.
router.get(
  "/:id/media",
  asyncHandler(async (req, res) => {
    const conv = await assertMember(param(req.params.id), req.userId);
    const kind =
      req.query.kind === "image" || req.query.kind === "file"
        ? req.query.kind
        : undefined;
    const rows = await fetchMessages(
      {
        conversation: conv._id,
        deleted: false,
        ...(kind
          ? { "attachment.kind": kind }
          : { "attachment.url": { $exists: true } }),
      },
      -1,
      80,
    );
    res.json(rows.map(toMessageDTO));
  }),
);

router.post(
  "/:id/messages",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    const { content, replyTo, attachmentId } = sendSchema.parse(req.body);

    await assertDirectChatOpen(me, conv);
    if (conv.isGroup && conv.onlyAdminsMessage && !isGroupAdmin(conv, me)) {
      throw new HttpError(
        403,
        "Only group admins can send messages in this group",
      );
    }
    if (conv.status === "declined")
      throw new HttpError(403, "This request wasn't accepted");
    if (conv.status === "pending") {
      if (conv.requester?.toString() !== me)
        throw new HttpError(403, "Accept this request to reply");
      if (attachmentId || replyTo)
        throw new HttpError(
          400,
          "Until they accept, you can only send a short text message",
        );
      if (content.length > INTRO_MAX_CHARS) {
        throw new HttpError(
          400,
          `Intro messages are limited to ${INTRO_MAX_CHARS} characters`,
        );
      }
      if (
        await Message.exists({
          conversation: conv._id,
          sender: me,
          system: { $ne: true },
        } as never)
      ) {
        throw new HttpError(
          403,
          "You've already sent your intro. Wait for them to accept.",
        );
      }
    }

    if (
      replyTo &&
      !(await Message.exists({ _id: replyTo, conversation: conv._id }))
    ) {
      throw new HttpError(
        400,
        "The message you're replying to no longer exists",
      );
    }

    let attachment: Record<string, unknown> | undefined;
    if (attachmentId) {
      const up = await Upload.findOne({ _id: attachmentId, owner: me }).lean<{
        _id: unknown;
        url: string;
        name: string;
        size: number;
        mime: string;
        kind: "image" | "file" | "audio";
        duration?: number;
      }>();
      if (!up)
        throw new HttpError(
          400,
          "That attachment could not be found, please upload it again",
        );
      attachment = {
        upload: up._id,
        url: up.url,
        name: up.name,
        size: up.size,
        mime: up.mime,
        kind: up.kind,
        duration: up.duration,
      };
    }

    const dto = await postMessage(conv, me, {
      content,
      replyTo,
      attachment,
      mentions: await resolveMentions(conv, content, me),
    });
    res.status(201).json(dto);
  }),
);

router.patch(
  "/:id/messages/:messageId",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    const messageId = param(req.params.messageId);
    if (!isObjectId(messageId)) throw new HttpError(404, "Message not found");
    const { content } = editSchema.parse(req.body);

    const msg = await Message.findOne({
      _id: messageId,
      conversation: conv._id,
    });
    if (!msg) throw new HttpError(404, "Message not found");
    if (msg.sender.toString() !== me)
      throw new HttpError(403, "You can only edit your own messages");
    if (msg.deleted || msg.system)
      throw new HttpError(400, "This message can't be edited");
    if (!content && !msg.attachment)
      throw new HttpError(400, "Message cannot be empty");

    if (content !== msg.content) {
      msg.content = content;
      msg.set("mentions", await resolveMentions(conv, content, me));
      msg.edited = true;
      await msg.save();
      emitToUsers(ids(conv), "message:updated", await loadMessageDTO(msg._id));
    }
    res.json(await loadMessageDTO(msg._id));
  }),
);

// One reaction per person per message (like WhatsApp): a new emoji replaces yours, the same emoji removes it.
router.post(
  "/:id/messages/:messageId/reactions",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    const messageId = param(req.params.messageId);
    if (!isObjectId(messageId)) throw new HttpError(404, "Message not found");
    const { emoji } = emojiSchema.parse(req.body);
    if (conv.status === "pending" || conv.status === "declined") {
      throw new HttpError(403, "Reactions unlock once the request is accepted");
    }

    const msg = await Message.findOne({
      _id: messageId,
      conversation: conv._id,
    })
      .select("reactions deleted system")
      .lean<{
        deleted: boolean;
        system?: boolean;
        reactions?: { emoji: string; user: { toString(): string } }[];
      }>();
    if (!msg) throw new HttpError(404, "Message not found");
    if (msg.deleted || msg.system)
      throw new HttpError(400, "You can't react to this message");

    const reactions = msg.reactions ?? [];
    const mine = reactions.filter((r) => r.user.toString() === me);
    // Remove everything I currently have on this message (normally exactly one entry).
    const clearMine = () =>
      Promise.all(
        mine.map((r) =>
          Message.updateOne({ _id: messageId }, {
            $pull: { reactions: { emoji: r.emoji, user: me } },
          } as never),
        ),
      );

    if (mine.some((r) => r.emoji === emoji)) {
      // Same emoji again: remove my reaction.
      await clearMine();
    } else {
      const othersEmoji = new Set(
        reactions.filter((r) => r.user.toString() !== me).map((r) => r.emoji),
      );
      if (
        !othersEmoji.has(emoji) &&
        othersEmoji.size >= MAX_DISTINCT_REACTIONS
      ) {
        throw new HttpError(
          400,
          "This message has too many different reactions",
        );
      }
      // Replace: drop what I had, then add the new one. The push only applies while I have no reaction,
      // so simultaneous taps can never leave me with two.
      await clearMine();
      await Message.updateOne(
        { _id: messageId, "reactions.user": { $ne: me } } as never,
        { $push: { reactions: { emoji, user: me } } } as never,
      );
    }

    const dto = await loadMessageDTO(messageId);
    emitToUsers(ids(conv), "message:updated", dto);
    res.json(dto);
  }),
);

// ---- pinned messages (up to 3 per chat) -----------------------------------------------------------------------

const MAX_PINS = 3;

/** Removes one pin. Pulls the exact stored entry so it also works on databases that only match whole elements. */
async function unpin(
  conv: {
    _id: unknown;
    pinned?: { message: { toString(): string }; by: unknown; at: Date }[];
  },
  messageId: string,
) {
  const entry = conv.pinned?.find((p) => p.message.toString() === messageId);
  if (!entry) return;
  await Conversation.updateOne({ _id: conv._id }, {
    $pull: { pinned: { message: entry.message, by: entry.by, at: entry.at } },
  } as never);
}

const pinTarget = async (req: {
  params: Record<string, string | string[] | undefined>;
  userId: string;
}) => {
  const conv = await assertMember(param(req.params.id), req.userId);
  if (conv.status === "pending" || conv.status === "declined") {
    throw new HttpError(403, "Pinning unlocks once the request is accepted");
  }
  const messageId = param(req.params.messageId);
  if (!isObjectId(messageId)) throw new HttpError(404, "Message not found");
  const msg = await Message.findOne({ _id: messageId, conversation: conv._id })
    .select("deleted system")
    .lean<{ deleted: boolean; system?: boolean }>();
  if (!msg) throw new HttpError(404, "Message not found");
  return { conv, messageId, msg };
};

router.post(
  "/:id/messages/:messageId/pin",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const { conv, messageId, msg } = await pinTarget(req);
    if (msg.deleted || msg.system)
      throw new HttpError(400, "This message can't be pinned");

    const pinned = conv.pinned ?? [];
    if (!pinned.some((p) => p.message.toString() === messageId)) {
      if (pinned.length >= MAX_PINS)
        throw new HttpError(
          400,
          `You can pin up to ${MAX_PINS} messages. Unpin one first.`,
        );
      await Conversation.updateOne(
        { _id: conv._id, "pinned.message": { $ne: messageId } } as never,
        {
          $push: { pinned: { message: messageId, by: me, at: new Date() } },
        } as never,
      );
      await postSystemMessage(conv._id, me, "pinned a message", ids(conv));
    }
    await emitPins(conv._id.toString(), ids(conv));
    res.json({ ok: true });
  }),
);

router.delete(
  "/:id/messages/:messageId/pin",
  asyncHandler(async (req, res) => {
    const conv = await assertMember(param(req.params.id), req.userId);
    const messageId = param(req.params.messageId);
    if (!isObjectId(messageId)) throw new HttpError(404, "Message not found");
    await unpin(conv, messageId);
    await emitPins(conv._id.toString(), ids(conv));
    res.json({ ok: true });
  }),
);

// The receiver of a request accepts or declines it.
for (const action of ["accept", "decline"] as const) {
  router.post(
    `/:id/${action}`,
    asyncHandler(async (req, res) => {
      const me = req.userId;
      const conv = await assertMember(param(req.params.id), me);
      // A declined request can still be accepted later by the person who declined it.
      const answerable =
        conv.status === "pending" ||
        (conv.status === "declined" && action === "accept");
      if (!answerable)
        throw new HttpError(400, "There's no pending request here");
      if (conv.requester?.toString() === me)
        throw new HttpError(403, "Only the person who was asked can answer");

      const status = action === "accept" ? "active" : "declined";
      await Conversation.updateOne({ _id: conv._id }, { status });
      emitConversationStatus(conv, status);
      res.json({ ok: true, status });
    }),
  );
}

router.post(
  "/:id/read",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    // Opening a request must not tell the sender it was seen.
    if (conv.status === "pending" && conv.requester?.toString() !== me) {
      res.json({ ok: true });
      return;
    }

    const result = await Message.updateMany(
      { conversation: conv._id, sender: { $ne: me }, readBy: { $ne: me } },
      { $addToSet: { readBy: me } },
    );

    if (result.modifiedCount > 0) {
      emitToUsers(
        ids(conv),
        "messages:read",
        { conversationId: conv._id.toString(), userId: me },
        me,
      );
    }
    res.json({ ok: true });
  }),
);

router.delete(
  "/:id/messages/:messageId",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const conv = await assertMember(param(req.params.id), me);
    const messageId = param(req.params.messageId);
    if (!isObjectId(messageId)) throw new HttpError(404, "Message not found");

    const msg = await Message.findOne({
      _id: messageId,
      conversation: conv._id,
    });
    if (!msg) throw new HttpError(404, "Message not found");
    if (msg.sender.toString() !== me)
      throw new HttpError(403, "You can only delete your own messages");
    if (msg.system) throw new HttpError(400, "This message can't be deleted");

    if (!msg.deleted) {
      const upload = msg.attachment?.upload;
      msg.deleted = true;
      msg.content = "";
      msg.set("reactions", []);
      msg.set("attachment", undefined);
      await msg.save();
      if (upload) {
        // Best effort: the message is already gone for everyone.
        const doc = await Upload.findById(upload).lean<
          StoredDoc & { _id: unknown }
        >();
        if (doc) await releaseUploads([doc]);
      }
    }

    await Star.deleteMany({ message: msg._id });
    emitToUsers(ids(conv), "message:deleted", {
      conversationId: conv._id.toString(),
      messageId: msg._id.toString(),
    });
    if ((conv.pinned ?? []).some((p) => p.message.toString() === messageId)) {
      await unpin(conv, messageId);
      await emitPins(conv._id.toString(), ids(conv));
    }
    res.json({ ok: true });
  }),
);

/* ------------------------- forward / star / chat prefs ------------------------ */

const forwardSchema = z.object({
  conversationIds: z
    .array(objectId)
    .min(1, "Pick a chat")
    .max(5, "You can forward to up to 5 chats"),
});

// Forward one message to up to 5 other chats you're in. Each target succeeds or fails on its own.
router.post(
  "/:id/messages/:messageId/forward",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const source = await assertMember(param(req.params.id), me);
    const messageId = param(req.params.messageId);
    if (!isObjectId(messageId)) throw new HttpError(404, "Message not found");
    const msg = await Message.findOne({
      _id: messageId,
      conversation: source._id,
    });
    if (!msg || msg.deleted) throw new HttpError(404, "Message not found");
    if (msg.system) throw new HttpError(400, "This message can't be forwarded");
    const { conversationIds } = forwardSchema.parse(req.body);

    const results: { conversationId: string; ok: boolean; error?: string }[] =
      [];
    for (const targetId of new Set(conversationIds)) {
      try {
        const target = await assertMember(targetId, me);
        await assertDirectChatOpen(me, target);
        if (
          target.isGroup &&
          target.onlyAdminsMessage &&
          !isGroupAdmin(target, me)
        ) {
          throw new HttpError(
            403,
            "Only group admins can send messages in this group",
          );
        }
        if (target.status === "pending" || target.status === "declined") {
          throw new HttpError(403, "You can't forward into a chat request");
        }

        // The copy gets its own Upload row (same stored file), so deleting either message keeps the other working.
        let attachment: Record<string, unknown> | undefined;
        if (msg.attachment) {
          const up = await Upload.findById(msg.attachment.upload).lean<{
            storage?: "local" | "cloudinary";
            filename: string;
            url: string;
            resourceType?: "image" | "raw";
            name: string;
            size: number;
            mime: string;
            kind: "image" | "file" | "audio";
            duration?: number;
          }>();
          if (!up) throw new HttpError(410, "The file is no longer available");
          const copy = await Upload.create({
            owner: me,
            storage: up.storage,
            filename: up.filename,
            url: up.url,
            resourceType: up.resourceType,
            name: up.name,
            size: up.size,
            mime: up.mime,
            kind: up.kind,
            duration: up.duration,
          });
          attachment = {
            upload: copy._id,
            url: up.url,
            name: up.name,
            size: up.size,
            mime: up.mime,
            kind: up.kind,
            duration: up.duration,
          };
        }
        await postMessage(target, me, {
          content: msg.content,
          attachment,
          forwarded: true,
        });
        results.push({ conversationId: targetId, ok: true });
      } catch (err) {
        results.push({
          conversationId: targetId,
          ok: false,
          error:
            err instanceof HttpError
              ? err.message
              : "Couldn't forward to this chat",
        });
      }
    }
    res.json({ results });
  }),
);

/** Star / unstar: a private bookmark. Other tabs are told through `stars:update`. */
async function setStar(
  req: {
    userId: string;
    params: Record<string, string | string[] | undefined>;
  },
  starred: boolean,
) {
  const me = req.userId;
  const conv = await assertMember(param(req.params.id), me);
  const messageId = param(req.params.messageId);
  if (!isObjectId(messageId)) throw new HttpError(404, "Message not found");
  const msg = await Message.findOne({ _id: messageId, conversation: conv._id })
    .select("deleted system")
    .lean<{ deleted: boolean; system?: boolean }>();
  if (!msg) throw new HttpError(404, "Message not found");
  if (starred) {
    if (msg.deleted || msg.system)
      throw new HttpError(400, "This message can't be starred");
    await Star.updateOne(
      { user: me, message: messageId } as never,
      { $setOnInsert: { conversation: conv._id } },
      { upsert: true },
    );
  } else {
    await Star.deleteOne({ user: me, message: messageId } as never);
  }
  emitToUsers([me], "stars:update", {
    messageId,
    conversationId: conv._id.toString(),
    starred,
  });
}

router.post(
  "/:id/messages/:messageId/star",
  asyncHandler(async (req, res) => {
    await setStar(req, true);
    res.json({ ok: true, starred: true });
  }),
);

router.delete(
  "/:id/messages/:messageId/star",
  asyncHandler(async (req, res) => {
    await setStar(req, false);
    res.json({ ok: true, starred: false });
  }),
);

const MAX_PINNED_CHATS = 3;

async function updateChatPrefs(
  req: {
    userId: string;
    params: Record<string, string | string[] | undefined>;
  },
  change: "pin" | "unpin" | "archive" | "unarchive",
) {
  const me = req.userId;
  const conv = await assertMember(param(req.params.id), me);
  const cid = conv._id;
  if (change === "pin") {
    const mine = await User.findById(me)
      .select("pinnedChats")
      .lean<{ pinnedChats?: Types.ObjectId[] }>();
    const pinned = mine?.pinnedChats ?? [];
    if (
      !pinned.some((p) => p.equals(cid)) &&
      pinned.length >= MAX_PINNED_CHATS
    ) {
      throw new HttpError(400, `You can pin up to ${MAX_PINNED_CHATS} chats`);
    }
    await User.updateOne({ _id: me }, { $addToSet: { pinnedChats: cid } });
    await User.updateOne({ _id: me }, { $pull: { archivedChats: cid } });
  } else if (change === "unpin") {
    await User.updateOne({ _id: me }, { $pull: { pinnedChats: cid } });
  } else if (change === "archive") {
    await User.updateOne({ _id: me }, { $addToSet: { archivedChats: cid } });
    await User.updateOne({ _id: me }, { $pull: { pinnedChats: cid } });
  } else {
    await User.updateOne({ _id: me }, { $pull: { archivedChats: cid } });
  }
  await emitSelfUpdated(me);
  const user = await User.findById(me).lean<UserLean>();
  return { user: user ? toSelfDTO(user) : null };
}

router.post(
  "/:id/chat-pin",
  asyncHandler(
    async (req, res) => void res.json(await updateChatPrefs(req, "pin")),
  ),
);
router.delete(
  "/:id/chat-pin",
  asyncHandler(
    async (req, res) => void res.json(await updateChatPrefs(req, "unpin")),
  ),
);
router.post(
  "/:id/archive",
  asyncHandler(
    async (req, res) => void res.json(await updateChatPrefs(req, "archive")),
  ),
);
router.delete(
  "/:id/archive",
  asyncHandler(
    async (req, res) => void res.json(await updateChatPrefs(req, "unarchive")),
  ),
);

export default router;
