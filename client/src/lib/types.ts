export interface User {
  id: string;
  username: string;
  displayName: string;
  lastSeen?: string;
  /** Private accounts: new people must send a request that the owner accepts. */
  isPrivate?: boolean;
  bio?: string;
  /** Short status line ("At work", "Busy"). */
  status?: string;
  avatarUrl?: string;
  /** Anonymised placeholder left behind by a deleted account. */
  deleted?: boolean;
  /** Only present on your own account. */
  email?: string;
  /** Only present on your own account: hide my online / last-seen from others. */
  hideLastSeen?: boolean;
  /** Only present on your own account: you may review user reports (ADMIN_USERNAMES on the server). */
  isSiteAdmin?: boolean;
  /** Only present on your own account: chats I pinned to the top (max 3) and archived. */
  pinnedChats?: string[];
  archivedChats?: string[];
}

export interface Reaction {
  emoji: string;
  users: string[];
}

export interface Attachment {
  url: string;
  name: string;
  size: number;
  mime: string;
  kind: "image" | "file" | "audio";
  /** Voice messages: length in seconds. */
  duration?: number | null;
}

/** Snapshot of the message being replied to. */
export interface ReplyRef {
  id: string;
  sender: string;
  senderName?: string;
  content: string;
  deleted: boolean;
  attachmentKind: "image" | "file" | "audio" | null;
}

export interface Message {
  id: string;
  conversation: string;
  sender: string;
  senderName?: string;
  content: string;
  deleted: boolean;
  edited: boolean;
  /** Centred notices such as "Ann added Bob". */
  system: boolean;
  readBy: string[];
  reactions: Reaction[];
  attachment: Attachment | null;
  replyTo: ReplyRef | null;
  /** Copied here from another chat. */
  forwarded?: boolean;
  /** User ids named with @username in a group message. */
  mentions?: string[];
  createdAt: string;
}

/** One row of the "Starred messages" list. */
export interface StarItem {
  messageId: string;
  conversationId: string;
  starredAt: string;
  message: Message;
}

export interface ForwardResult {
  conversationId: string;
  ok: boolean;
  error?: string;
}

export interface UploadResult extends Attachment {
  id: string;
}

export interface ConversationPatch {
  id: string;
  name?: string;
  /** The group owner. */
  admin?: string;
  /** Extra admins the owner or other admins promoted (the owner is not listed here). */
  admins?: string[];
  description?: string;
  avatarUrl?: string;
  onlyAdminsMessage?: boolean;
  participants: User[];
}

/** Small preview of a pinned message, shown in the bar above the chat. */
export interface PinPreview {
  messageId: string;
  content: string;
  senderName: string;
  attachmentKind: "image" | "file" | "audio" | null;
  pinnedBy: string;
  pinnedAt: string;
}

export type ConversationStatus = "active" | "pending" | "declined";

export interface Conversation {
  id: string;
  isGroup: boolean;
  name?: string;
  /** The group owner. */
  admin?: string;
  /** Extra admins promoted by the owner or other admins (the owner isn't listed). */
  admins?: string[];
  /** Groups: short description, photo, and "only admins can send messages" mode. */
  description?: string;
  avatarUrl?: string;
  onlyAdminsMessage?: boolean;
  /** Groups, admins only: the invite link code (null = no active link). */
  inviteCode?: string | null;
  createdBy: string;
  /** 1:1 chats with a private account start "pending" until the other person accepts. */
  status: ConversationStatus;
  requester?: string;
  participants: User[];
  pins: PinPreview[];
  /** 1:1 chats only: I blocked the other person. */
  blockedByMe: boolean;
  lastMessage: Message | null;
  unreadCount: number;
  /** Unread messages in this group that @mention me. */
  unreadMentions?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface MessagePage {
  messages: Message[];
  hasMore: boolean;
  hasNewer: boolean;
}
