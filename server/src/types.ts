import type { Types } from "mongoose";

/** Plain (lean) shapes returned by queries, used by the serializers. */
export type ConversationStatus = "active" | "pending" | "declined";

export interface UserLean {
  _id: Types.ObjectId;
  username: string;
  displayName: string;
  lastSeen?: Date;
  isPrivate?: boolean;
  bio?: string;
  avatarUrl?: string;
  status?: string;
  hideLastSeen?: boolean;
  pinnedChats?: Types.ObjectId[];
  archivedChats?: Types.ObjectId[];
  email?: string;
  deleted?: boolean;
  blocked?: Types.ObjectId[];
  tokenVersion?: number;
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
  kind: "image" | "file" | "audio";
  duration?: number;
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
  forwarded?: boolean;
  mentions?: Types.ObjectId[];
  readBy: Types.ObjectId[];
  reactions?: { emoji: string; user: Types.ObjectId }[];
  attachment?: AttachmentLean | null;
  replyTo?: ReplyLean | Types.ObjectId | null;
  createdAt: Date;
}

/** A pinned message after `populate("pinned.message")`. */
export interface PinnedLean {
  message:
    | {
        _id: Types.ObjectId;
        content: string;
        sender: Types.ObjectId | NamedRef;
        attachment?: AttachmentLean | null;
        deleted: boolean;
        system?: boolean;
      }
    | Types.ObjectId
    | null;
  by: Types.ObjectId;
  at: Date;
}

/** A pinned message after `populate("pinned.message")`. */
export interface PinnedLean {
  message:
    | {
        _id: Types.ObjectId;
        content: string;
        sender: Types.ObjectId | NamedRef;
        attachment?: AttachmentLean | null;
        deleted: boolean;
        system?: boolean;
      }
    | Types.ObjectId
    | null;
  by: Types.ObjectId;
  at: Date;
}

export interface ConversationLean {
  _id: Types.ObjectId;
  isGroup: boolean;
  name?: string;
  admin?: Types.ObjectId;
  admins?: Types.ObjectId[];
  inviteCode?: string;
  description?: string;
  avatarUrl?: string;
  avatarRef?: {
    storage?: "local" | "cloudinary";
    filename: string;
    resourceType?: "image" | "raw";
  };
  onlyAdminsMessage?: boolean;
  createdBy: Types.ObjectId;
  status?: ConversationStatus;
  requester?: Types.ObjectId;
  participants: UserLean[];
  pinned?: PinnedLean[];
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
  admins?: Types.ObjectId[];
  onlyAdminsMessage?: boolean;
  avatarRef?: {
    storage?: "local" | "cloudinary";
    filename: string;
    resourceType?: "image" | "raw";
  };
  status?: ConversationStatus;
  requester?: Types.ObjectId;
  pinned?: { message: Types.ObjectId; by: Types.ObjectId; at: Date }[];
  participants: Types.ObjectId[];
}
