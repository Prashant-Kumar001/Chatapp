import { Types } from "mongoose";
import { Conversation } from "../models/Conversation";
import { Message } from "../models/Message";
import { User } from "../models/User";
import type { ConversationLean, ConversationMembers } from "../types";
import { HttpError, isObjectId } from "./errors";
import { emitToUsers } from "../socket/io";
import { toConversationDTO, toUserDTO } from "./serializers";

export const USER_FIELDS = "username displayName lastSeen isPrivate";

/** Loads a conversation (participant ids only) or throws 404 if the user is not a member. */
export async function assertMember(conversationId: string, userId: string) {
  if (!isObjectId(conversationId))
    throw new HttpError(404, "Conversation not found");
  const conv = await Conversation.findOne({
    _id: conversationId,
    participants: userId,
  })
    .select("participants isGroup admin name status requester")
    .lean<ConversationMembers>();
  if (!conv) throw new HttpError(404, "Conversation not found");
  return conv;
}

/** conversationId -> number of messages from others that `userId` has not read. */
export async function getUnreadCounts(
  userId: string,
  conversationIds: Types.ObjectId[],
) {
  const counts = new Map<string, number>();
  if (conversationIds.length === 0) return counts;

  const me = new Types.ObjectId(userId);
  const rows = await Message.aggregate<{ _id: Types.ObjectId; count: number }>([
    {
      $match: {
        conversation: { $in: conversationIds },
        sender: { $ne: me },
        readBy: { $ne: me },
        deleted: false,
        system: { $ne: true },
      },
    },
    { $group: { _id: "$conversation", count: { $sum: 1 } } },
  ]);
  for (const row of rows) counts.set(row._id.toString(), row.count);
  return counts;
}

export async function buildConversationDTO(
  conversationId: string,
  userId: string,
) {
  const conv = await Conversation.findOne({
    _id: conversationId,
    participants: userId,
  })
    .populate("participants", USER_FIELDS)
    .populate({
      path: "lastMessage",
      populate: { path: "sender", select: "displayName" },
    })
    .lean<ConversationLean>();
  if (!conv) throw new HttpError(404, "Conversation not found");

  const unread = await getUnreadCounts(userId, [conv._id]);
  return toConversationDTO(conv, unread.get(conv._id.toString()) ?? 0);
}

/** Name, admin and member list: what every member needs when a group changes. */
export async function emitConversationPatch(
  conversationId: string,
  recipients: string[],
) {
  const conv = await Conversation.findById(conversationId)
    .populate("participants", USER_FIELDS)
    .lean<ConversationLean>();
  if (!conv) return;
  emitToUsers(recipients, "conversation:updated", {
    id: conv._id.toString(),
    name: conv.name,
    admin: conv.admin?.toString(),
    participants: conv.participants.map(toUserDTO),
  });
}

/** Intro messages to a private account are short, plain text, and limited to one. */
export const INTRO_MAX_CHARS = 200;

/**
 * Private accounts can only be added to a group by someone they already chat with (an accepted 1:1 chat),
 * otherwise group invites would sidestep the request step.
 */
export async function assertCanAddToGroup(me: string, userIds: string[]) {
  const others = userIds.filter((id) => id !== me);
  if (others.length === 0) return;
  const priv = await User.find({ _id: { $in: others }, isPrivate: true })
    .select("displayName")
    .lean<{ _id: Types.ObjectId; displayName: string }[]>();
  if (priv.length === 0) return;

  const keys = priv.map((u) => [me, u._id.toString()].sort().join(":"));
  const connected = await Conversation.find({
    directKey: { $in: keys },
    status: { $nin: ["pending", "declined"] },
  })
    .select("directKey")
    .lean<{ directKey: string }[]>();
  const ok = new Set(connected.map((c) => c.directKey));
  const blocked = priv.filter(
    (u) => !ok.has([me, u._id.toString()].sort().join(":")),
  );
  if (blocked.length > 0) {
    const names = blocked.map((u) => u.displayName).join(", ");
    throw new HttpError(
      403,
      `${names} ${blocked.length > 1 ? "have private accounts" : "has a private account"}. Start a chat and get accepted first.`,
    );
  }
}

/** Tells both people in a 1:1 chat that its request status changed. */
export function emitConversationStatus(
  conv: {
    _id: Types.ObjectId;
    participants: Types.ObjectId[];
    requester?: Types.ObjectId;
  },
  status: string,
) {
  emitToUsers(conv.participants.map(String), "conversation:status", {
    id: conv._id.toString(),
    status,
    requester: conv.requester?.toString(),
  });
}
