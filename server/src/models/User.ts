import { Schema, model } from "mongoose";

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
  },
  { timestamps: true },
);

export const User = model("User", userSchema);
