import { Types } from "mongoose";
import { Conversation } from "../models/Conversation";
import { Message } from "../models/Message";
import type { ConversationLean, ConversationMembers } from "../types";
import { HttpError, isObjectId } from "./errors";
import { emitToUsers } from "../socket/io";
import { toConversationDTO, toUserDTO } from "./serializers";

export const USER_FIELDS = "username displayName lastSeen";

/** Loads a conversation (participant ids only) or throws 404 if the user is not a member. */
export async function assertMember(conversationId: string, userId: string) {
  if (!isObjectId(conversationId)) throw new HttpError(404, "Conversation not found");
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId })
    .select("participants isGroup admin name")
    .lean<ConversationMembers>();
  if (!conv) throw new HttpError(404, "Conversation not found");
  return conv;
}

/** conversationId -> number of messages from others that `userId` has not read. */
export async function getUnreadCounts(userId: string, conversationIds: Types.ObjectId[]) {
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

export async function buildConversationDTO(conversationId: string, userId: string) {
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId })
    .populate("participants", "username displayName lastSeen")
    .populate({ path: "lastMessage", populate: { path: "sender", select: "displayName" } })
    .lean<ConversationLean>();
  if (!conv) throw new HttpError(404, "Conversation not found");

  const unread = await getUnreadCounts(userId, [conv._id]);
  return toConversationDTO(conv, unread.get(conv._id.toString()) ?? 0);
}

/** Name, admin and member list: what every member needs when a group changes. */
export async function emitConversationPatch(conversationId: string, recipients: string[]) {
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
