export interface User {
  id: string;
  username: string;
  displayName: string;
  lastSeen?: string;
  /** Private accounts: new people must send a request that the owner accepts. */
  isPrivate?: boolean;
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
  kind: "image" | "file";
}

/** Snapshot of the message being replied to. */
export interface ReplyRef {
  id: string;
  sender: string;
  senderName?: string;
  content: string;
  deleted: boolean;
  attachmentKind: "image" | "file" | null;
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
  createdAt: string;
}

export interface UploadResult extends Attachment {
  id: string;
}

export interface ConversationPatch {
  id: string;
  name?: string;
  admin?: string;
  participants: User[];
}

export type ConversationStatus = "active" | "pending" | "declined";

export interface Conversation {
  id: string;
  isGroup: boolean;
  name?: string;
  admin?: string;
  createdBy: string;
  /** 1:1 chats with a private account start "pending" until the other person accepts. */
  status: ConversationStatus;
  requester?: string;
  participants: User[];
  lastMessage: Message | null;
  unreadCount: number;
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
