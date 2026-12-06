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
  },
  { timestamps: true },
);

export const User = model("User", userSchema);
