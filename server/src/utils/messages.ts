import type { Types } from "mongoose";
import { Conversation } from "../models/Conversation";
import { Message } from "../models/Message";
import { User } from "../models/User";
import { emitToUsers } from "../socket/io";
import type { MessageLean } from "../types";
import { toMessageDTO } from "./serializers";

type Filter = Record<string, unknown>;

/** Sender name plus a snapshot of the message being replied to (and its author's name). */
export const MESSAGE_POPULATE = [
  { path: "sender", select: "displayName" },
  {
    path: "replyTo",
    select: "sender content deleted attachment",
    populate: { path: "sender", select: "displayName" },
  },
];

export async function fetchMessages(filter: Filter, sort: 1 | -1, limit: number) {
  const rows = await Message.find(filter as never)
    .sort({ _id: sort })
    .limit(limit)
    .populate(MESSAGE_POPULATE)
    .lean();
  return rows as unknown as MessageLean[];
}

export async function loadMessageDTO(id: string | Types.ObjectId) {
  const row = await Message.findById(id).populate(MESSAGE_POPULATE).lean();
  if (!row) return null;
  return toMessageDTO(row as unknown as MessageLean);
}

/**
 * Stores a centred notice ("Ann added Bob") as the conversation's latest message and
 * pushes it to `recipients`. System messages are never counted as unread.
 */
export async function postSystemMessage(
  conversationId: Types.ObjectId | string,
  actorId: string,
  content: string,
  recipients: string[],
) {
  const created = await Message.create({
    conversation: conversationId,
    sender: actorId,
    content,
    system: true,
    readBy: [actorId],
  });
  await Conversation.updateOne({ _id: conversationId }, { lastMessage: created._id });
  const dto = await loadMessageDTO(created._id);
  if (dto) emitToUsers(recipients, "message:new", dto);
  return dto;
}

export async function displayNameOf(userId: string) {
  const u = await User.findById(userId).select("displayName").lean<{ displayName: string }>();
  return u?.displayName ?? "Someone";
}
