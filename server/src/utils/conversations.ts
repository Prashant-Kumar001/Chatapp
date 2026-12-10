import { Types } from "mongoose";
import { Conversation } from "../models/Conversation";
import { Message } from "../models/Message";
import { User } from "../models/User";
import type { ConversationLean, ConversationMembers, UserLean } from "../types";
import { HttpError, isObjectId } from "./errors";
import { emitToUsers } from "../socket/io";
import {
  toConversationDTO,
  toPinsDTO,
  toSelfDTO,
  toUserDTO,
} from "./serializers";

export const USER_FIELDS =
  "username displayName lastSeen hideLastSeen isPrivate bio status avatarUrl deleted";

/** Pulls the pinned messages (with their sender names) into a conversation query. */
export const PINNED_POPULATE = {
  path: "pinned.message",
  select: "content sender attachment deleted system",
  populate: { path: "sender", select: "displayName" },
} as const;

/** Ids of the people I have blocked. */
export async function blockedIdsOf(userId: string): Promise<Set<string>> {
  const me = await User.findById(userId)
    .select("blocked")
    .lean<{ blocked?: Types.ObjectId[] }>();
  return new Set((me?.blocked ?? []).map(String));
}

/** The owner or any promoted admin of a group. */
export function isGroupAdmin(
  conv: { isGroup: boolean; admin?: Types.ObjectId; admins?: Types.ObjectId[] },
  userId: string,
) {
  if (!conv.isGroup) return false;
  return (
    conv.admin?.toString() === userId ||
    (conv.admins ?? []).some((a) => a.toString() === userId)
  );
}

/** Who becomes owner when the owner goes: the longest-serving admin, otherwise the longest-standing member. */
export function nextOwner(
  conv: { admins?: Types.ObjectId[]; participants: Types.ObjectId[] },
  leaving: string,
) {
  const admins = (conv.admins ?? []).map(String).filter((id) => id !== leaving);
  const members = conv.participants.map(String).filter((id) => id !== leaving);
  return admins.find((id) => members.includes(id)) ?? members[0];
}

/** Loads a conversation (participant ids only) or throws 404 if the user is not a member. */
export async function assertMember(conversationId: string, userId: string) {
  if (!isObjectId(conversationId))
    throw new HttpError(404, "Conversation not found");
  const conv = await Conversation.findOne({
    _id: conversationId,
    participants: userId,
  })
    .select(
      "participants isGroup admin admins name status requester pinned onlyAdminsMessage avatarRef",
    )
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

/** Unread messages that @mention the user, per conversation. */
export async function getUnreadMentionCounts(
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
        mentions: me,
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
    .populate(PINNED_POPULATE)
    .populate({
      path: "lastMessage",
      populate: { path: "sender", select: "displayName" },
    })
    .lean<ConversationLean>();
  if (!conv) throw new HttpError(404, "Conversation not found");

  const [unread, blocked, mentions] = await Promise.all([
    getUnreadCounts(userId, [conv._id]),
    blockedIdsOf(userId),
    getUnreadMentionCounts(userId, [conv._id]),
  ]);
  return toConversationDTO(
    conv,
    unread.get(conv._id.toString()) ?? 0,
    userId,
    blocked,
    mentions.get(conv._id.toString()) ?? 0,
  );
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
    admins: (conv.admins ?? []).map(String),
    description: conv.description ?? "",
    avatarUrl: conv.avatarUrl,
    onlyAdminsMessage: Boolean(conv.onlyAdminsMessage),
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

  // Nobody can be added against a block (either direction) or after deleting their account.
  const involved = await User.find({ _id: { $in: [me, ...others] } })
    .select("displayName blocked deleted")
    .lean<
      {
        _id: Types.ObjectId;
        displayName: string;
        blocked?: Types.ObjectId[];
        deleted?: boolean;
      }[]
    >();
  const mine = new Set(
    (involved.find((u) => u._id.toString() === me)?.blocked ?? []).map(String),
  );
  for (const u of involved) {
    if (u._id.toString() === me) continue;
    const blockedMe = (u.blocked ?? []).some((b) => b.toString() === me);
    if (u.deleted || blockedMe || mine.has(u._id.toString())) {
      throw new HttpError(
        403,
        `You can't add ${u.deleted ? "a deleted account" : u.displayName} to a group`,
      );
    }
  }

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

/**
 * Tells everyone who shares a chat with this person (and their own other tabs) that their profile changed,
 * so names, pictures and bios update without a reload.
 */
export async function emitUserUpdated(userId: string) {
  const user = await User.findById(userId).lean<UserLean>();
  if (!user) return;
  const chats = await Conversation.find({ participants: userId })
    .select("participants")
    .lean<{ participants: Types.ObjectId[] }[]>();
  const audience = new Set<string>();
  for (const c of chats)
    for (const p of c.participants) audience.add(p.toString());
  emitToUsers(audience, "user:updated", toUserDTO(user), userId);
  emitToUsers([userId], "user:updated", toSelfDTO(user));
}

/** Sends my own up-to-date account (pinned / archived chats, settings) to all my open tabs and devices. */
export async function emitSelfUpdated(userId: string) {
  const user = await User.findById(userId).lean<UserLean>();
  if (user) emitToUsers([userId], "user:updated", toSelfDTO(user));
}

/**
 * Sending in a 1:1 chat is refused when either person blocked the other or the other account is gone.
 * The blocked person is only told they can't send, not that a block exists.
 */
export async function assertDirectChatOpen(
  me: string,
  conv: { isGroup: boolean; participants: Types.ObjectId[] },
) {
  if (conv.isGroup) return;
  const other = conv.participants.map(String).find((id) => id !== me);
  if (!other) return;
  const users = await User.find({ _id: { $in: [me, other] } })
    .select("blocked deleted")
    .lean<
      { _id: Types.ObjectId; blocked?: Types.ObjectId[]; deleted?: boolean }[]
    >();
  const mine = users.find((u) => u._id.toString() === me);
  const theirs = users.find((u) => u._id.toString() === other);
  if (theirs?.deleted) throw new HttpError(403, "This account was deleted");
  if ((mine?.blocked ?? []).some((b) => b.toString() === other)) {
    throw new HttpError(
      403,
      "You blocked this person. Unblock them to send messages.",
    );
  }
  if ((theirs?.blocked ?? []).some((b) => b.toString() === me)) {
    throw new HttpError(403, "You can't send messages in this chat");
  }
}

/** Sends the current pinned messages of a chat to everyone in it. */
export async function emitPins(conversationId: string, recipients: string[]) {
  const conv = await Conversation.findById(conversationId)
    .populate(PINNED_POPULATE)
    .select("pinned")
    .lean<ConversationLean>();
  if (!conv) return;
  emitToUsers(recipients, "conversation:pins", {
    id: conversationId,
    pins: toPinsDTO(conv.pinned),
  });
}
