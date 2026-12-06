export interface User {
  id: string;
  username: string;
  displayName: string;
  lastSeen?: string;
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

export interface Conversation {
  id: string;
  isGroup: boolean;
  name?: string;
  admin?: string;
  createdBy: string;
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
