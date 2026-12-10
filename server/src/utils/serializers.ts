import { config } from "../config";
import type { Types } from "mongoose";
import type {
  AttachmentLean,
  ConversationLean,
  MessageLean,
  NamedRef,
  PinnedLean,
  ReplyLean,
  UserLean,
} from "../types";

/** What other people may see about an account. Deleted accounts are reduced to a placeholder. */
export const toUserDTO = (u: UserLean) =>
  u.deleted
    ? {
        id: u._id.toString(),
        username: u.username,
        displayName: "Deleted user",
        bio: "",
        status: "",
        avatarUrl: undefined as string | undefined,
        lastSeen: undefined as string | undefined,
        isPrivate: false,
        deleted: true,
      }
    : {
        id: u._id.toString(),
        username: u.username,
        displayName: u.displayName,
        bio: u.bio ?? "",
        status: u.status ?? "",
        avatarUrl: u.avatarUrl,
        // People who hide their last seen simply have none to show.
        lastSeen: u.hideLastSeen ? undefined : u.lastSeen?.toISOString(),
        isPrivate: Boolean(u.isPrivate),
        deleted: false,
      };

/** The signed-in user's own account: adds private fields (email) that nobody else gets. */
export const toSelfDTO = (u: UserLean) => ({
  ...toUserDTO(u),
  lastSeen: u.lastSeen?.toISOString(),
  email: u.email ?? "",
  hideLastSeen: Boolean(u.hideLastSeen),
  // Can open the report review queue (set with ADMIN_USERNAMES on the server).
  isSiteAdmin: config.adminUsernames.includes(u.username.toLowerCase()),
  pinnedChats: (u.pinnedChats ?? []).map((id) => id.toString()),
  archivedChats: (u.archivedChats ?? []).map((id) => id.toString()),
});

const isNamed = (v: unknown): v is NamedRef =>
  typeof v === "object" && v !== null && "displayName" in v;
const refId = (v: Types.ObjectId | NamedRef) =>
  (isNamed(v) ? v._id : v).toString();
const refName = (v: Types.ObjectId | NamedRef) =>
  isNamed(v) ? v.displayName : undefined;

const toAttachmentDTO = (a?: AttachmentLean | null) =>
  a
    ? {
        url: a.url,
        name: a.name,
        size: a.size,
        mime: a.mime,
        kind: a.kind,
        duration: a.duration ?? null,
      }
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
  forwarded: Boolean(m.forwarded),
  mentions: m.deleted ? [] : (m.mentions ?? []).map((id) => id.toString()),
  readBy: m.readBy.map((id) => id.toString()),
  reactions: m.deleted ? [] : groupReactions(m.reactions),
  attachment: m.deleted ? null : toAttachmentDTO(m.attachment),
  replyTo: toReplyDTO(m.replyTo),
  createdAt: m.createdAt.toISOString(),
});

/** Pinned messages as small previews (deleted ones are dropped). */
export const toPinsDTO = (pinned: PinnedLean[] = []) =>
  pinned.flatMap((p) => {
    const m = p.message;
    if (!m || !("content" in m) || m.deleted) return [];
    return [
      {
        messageId: m._id.toString(),
        content: m.content.slice(0, 120),
        senderName: refName(m.sender) ?? "",
        attachmentKind: m.attachment?.kind ?? null,
        pinnedBy: p.by.toString(),
        pinnedAt: p.at.toISOString(),
      },
    ];
  });

export const toConversationDTO = (
  c: ConversationLean,
  unreadCount: number,
  meId: string,
  blockedByMe: ReadonlySet<string> = new Set(),
  unreadMentions = 0,
) => ({
  id: c._id.toString(),
  isGroup: c.isGroup,
  name: c.name,
  admin: c.admin?.toString(),
  admins: (c.admins ?? []).map(String),
  description: c.description ?? "",
  avatarUrl: c.avatarUrl,
  onlyAdminsMessage: Boolean(c.onlyAdminsMessage),
  // Only admins are given the invite link (members could otherwise share it around).
  inviteCode:
    c.isGroup &&
    (c.admin?.toString() === meId ||
      (c.admins ?? []).some((a) => a.toString() === meId))
      ? (c.inviteCode ?? null)
      : undefined,
  createdBy: c.createdBy.toString(),
  status: c.status ?? "active",
  requester: c.requester?.toString(),
  participants: c.participants.map(toUserDTO),
  pins: toPinsDTO(c.pinned),
  // Only the blocker is told about a block; the blocked person just finds they can't send.
  blockedByMe:
    !c.isGroup &&
    c.participants.some(
      (p) => p._id.toString() !== meId && blockedByMe.has(p._id.toString()),
    ),
  lastMessage: c.lastMessage ? toMessageDTO(c.lastMessage) : null,
  // A request I declined stays in my Requests tab but must not nag me with a badge.
  unreadCount:
    c.status === "declined" && c.requester?.toString() !== meId
      ? 0
      : unreadCount,
  // Unread messages that @mention me (groups), so the chat list can show an "@" badge.
  unreadMentions:
    c.status === "declined" && c.requester?.toString() !== meId
      ? 0
      : unreadMentions,
  createdAt: c.createdAt.toISOString(),
  updatedAt: c.updatedAt.toISOString(),
});
