import type { Types } from "mongoose";
import type {
  AttachmentLean,
  ConversationLean,
  MessageLean,
  NamedRef,
  ReplyLean,
  UserLean,
} from "../types";

export const toUserDTO = (u: UserLean) => ({
  id: u._id.toString(),
  username: u.username,
  displayName: u.displayName,
  lastSeen: u.lastSeen?.toISOString(),
  isPrivate: Boolean(u.isPrivate),
});

const isNamed = (v: unknown): v is NamedRef =>
  typeof v === "object" && v !== null && "displayName" in v;
const refId = (v: Types.ObjectId | NamedRef) =>
  (isNamed(v) ? v._id : v).toString();
const refName = (v: Types.ObjectId | NamedRef) =>
  isNamed(v) ? v.displayName : undefined;

const toAttachmentDTO = (a?: AttachmentLean | null) =>
  a
    ? { url: a.url, name: a.name, size: a.size, mime: a.mime, kind: a.kind }
    : null;

function groupReactions(list: { emoji: string; user: Types.ObjectId }[] = []) {
  const byEmoji = new Map<string, string[]>();
  for (const r of list) {
    const users = byEmoji.get(r.emoji) ?? [];
    const id = r.user.toString();
    if (!users.includes(id)) users.push(id);
    byEmoji.set(r.emoji, users);
  }
  return [...byEmoji].map(([emoji, users]) => ({ emoji, users }));
}

const isReply = (v: unknown): v is ReplyLean =>
  typeof v === "object" && v !== null && "content" in v;

function toReplyDTO(r: MessageLean["replyTo"]) {
  if (!isReply(r)) return null;
  return {
    id: r._id.toString(),
    sender: refId(r.sender),
    senderName: refName(r.sender),
    content: r.deleted ? "" : r.content.slice(0, 140),
    deleted: r.deleted,
    attachmentKind: r.deleted ? null : (r.attachment?.kind ?? null),
  };
}

export const toMessageDTO = (m: MessageLean) => ({
  id: m._id.toString(),
  conversation: m.conversation.toString(),
  sender: refId(m.sender),
  senderName: refName(m.sender),
  content: m.deleted ? "" : m.content,
  deleted: m.deleted,
  edited: Boolean(m.edited),
  system: Boolean(m.system),
  readBy: m.readBy.map((id) => id.toString()),
  reactions: m.deleted ? [] : groupReactions(m.reactions),
  attachment: m.deleted ? null : toAttachmentDTO(m.attachment),
  replyTo: toReplyDTO(m.replyTo),
  createdAt: m.createdAt.toISOString(),
});

export const toConversationDTO = (
  c: ConversationLean,
  unreadCount: number,
) => ({
  id: c._id.toString(),
  isGroup: c.isGroup,
  name: c.name,
  admin: c.admin?.toString(),
  createdBy: c.createdBy.toString(),
  status: c.status ?? "active",
  requester: c.requester?.toString(),
  participants: c.participants.map(toUserDTO),
  lastMessage: c.lastMessage ? toMessageDTO(c.lastMessage) : null,
  unreadCount,
  createdAt: c.createdAt.toISOString(),
  updatedAt: c.updatedAt.toISOString(),
});
