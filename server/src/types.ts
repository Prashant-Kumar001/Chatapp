import type { Types } from "mongoose";

/** Plain (lean) shapes returned by queries, used by the serializers. */
export type ConversationStatus = "active" | "pending" | "declined";

export interface UserLean {
  _id: Types.ObjectId;
  username: string;
  displayName: string;
  lastSeen?: Date;
  isPrivate?: boolean;
}

/** A user populated with just a name (message senders). */
export interface NamedRef {
  _id: Types.ObjectId;
  displayName: string;
}

export interface AttachmentLean {
  upload: Types.ObjectId;
  url: string;
  name: string;
  size: number;
  mime: string;
  kind: "image" | "file";
}

export interface ReplyLean {
  _id: Types.ObjectId;
  sender: Types.ObjectId | NamedRef;
  content: string;
  deleted: boolean;
  attachment?: AttachmentLean | null;
}

export interface MessageLean {
  _id: Types.ObjectId;
  conversation: Types.ObjectId;
  sender: Types.ObjectId | NamedRef;
  content: string;
  deleted: boolean;
  edited?: boolean;
  system?: boolean;
  readBy: Types.ObjectId[];
  reactions?: { emoji: string; user: Types.ObjectId }[];
  attachment?: AttachmentLean | null;
  replyTo?: ReplyLean | Types.ObjectId | null;
  createdAt: Date;
}

export interface ConversationLean {
  _id: Types.ObjectId;
  isGroup: boolean;
  name?: string;
  admin?: Types.ObjectId;
  createdBy: Types.ObjectId;
  status?: ConversationStatus;
  requester?: Types.ObjectId;
  participants: UserLean[];
  lastMessage?: MessageLean | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Conversation with participants left as plain ids (membership checks). */
export interface ConversationMembers {
  _id: Types.ObjectId;
  isGroup: boolean;
  name?: string;
  admin?: Types.ObjectId;
  status?: ConversationStatus;
  requester?: Types.ObjectId;
  participants: Types.ObjectId[];
}
