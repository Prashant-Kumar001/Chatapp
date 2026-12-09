import { Schema, model } from "mongoose";

/** Where a profile picture is stored, so it can be deleted when replaced. */
const avatarRefSchema = new Schema(
  {
    storage: { type: String, enum: ["local", "cloudinary"], default: "local" },
    filename: { type: String, required: true },
    resourceType: { type: String, enum: ["image", "raw"] },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 24,
    },
    displayName: { type: String, required: true, trim: true, maxlength: 40 },
    // Never returned unless explicitly selected (login only).
    passwordHash: { type: String, required: true, select: false },
    lastSeen: { type: Date, default: Date.now },
    // Private accounts: strangers can only send one short intro message until the owner accepts.
    isPrivate: { type: Boolean, default: false },
    bio: { type: String, trim: true, maxlength: 160, default: "" },
    // Short status line shown under the name ("At work", "Busy", …).
    status: { type: String, trim: true, maxlength: 60, default: "" },
    // Hides "online" and "last seen" from everyone else (you still see theirs).
    hideLastSeen: { type: Boolean, default: false },
    avatarUrl: { type: String },
    avatarRef: { type: avatarRefSchema },
    // Optional; only used to send password-reset links. Never shown to other people.
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    // People I blocked. They can't message me, request a chat, or add me to groups (and I can't message them).
    blocked: [{ type: Schema.Types.ObjectId, ref: "User" }],
    // Chat list preferences (private to me): up to 3 pinned chats on top, and archived chats tucked away.
    pinnedChats: [{ type: Schema.Types.ObjectId, ref: "Conversation" }],
    archivedChats: [{ type: Schema.Types.ObjectId, ref: "Conversation" }],
    // Bumped on password change/reset and account deletion; tokens signed with an older value stop working.
    tokenVersion: { type: Number, default: 0 },
    deleted: { type: Boolean, default: false },
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
  },
  { timestamps: true },
);

export const User = model("User", userSchema);
