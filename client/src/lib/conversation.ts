import type { Conversation, Message, User } from "./types";

export function otherUser(conv: Conversation, meId: string): User | undefined {
  return conv.participants.find((p) => p.id !== meId);
}

/** The group owner or any promoted admin. */
export const isGroupAdmin = (
  c: Pick<Conversation, "isGroup" | "admin" | "admins">,
  userId: string,
) => c.isGroup && (c.admin === userId || !!c.admins?.includes(userId));

/** A request someone sent me: still pending, or declined by me (I can still accept it later). */
export const isIncomingRequest = (c: Conversation, meId: string) =>
  !c.isGroup &&
  (c.status === "pending" || c.status === "declined") &&
  !!c.requester &&
  c.requester !== meId;

/** Max length of the single intro message allowed before a private account accepts. */
export const INTRO_MAX_CHARS = 200;

export function conversationTitle(conv: Conversation, meId: string) {
  if (conv.isGroup) return conv.name || "Group";
  return otherUser(conv, meId)?.displayName ?? "Unknown user";
}

/** One-line description of a message body: its text, or what was attached. */
export function messageSummary(
  m: Pick<Message, "content" | "attachment" | "deleted">,
) {
  if (m.deleted) return "Message deleted";
  if (m.content)
    return m.attachment?.kind === "image" ? `📷 ${m.content}` : m.content;
  if (m.attachment) {
    if (m.attachment.kind === "audio") return "🎤 Voice message";
    return m.attachment.kind === "image"
      ? "📷 Photo"
      : `📎 ${m.attachment.name}`;
  }
  return "";
}

export function previewText(conv: Conversation, meId: string) {
  const m = conv.lastMessage;
  if (!m) return conv.isGroup ? "Group created" : "Say hello 👋";

  if (m.system) {
    const who = m.sender === meId ? "You" : (m.senderName ?? "Someone");
    return `${who} ${m.content}`;
  }
  const body = messageSummary(m);
  if (m.deleted) return body;
  if (m.sender === meId) return `You: ${body}`;
  if (conv.isGroup) {
    const first = (
      m.senderName ??
      conv.participants.find((p) => p.id === m.sender)?.displayName
    )?.split(" ")[0];
    return first ? `${first}: ${body}` : body;
  }
  return body;
}
