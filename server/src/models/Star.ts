import { Schema, model } from "mongoose";

/** A message one person starred. Private to that person. */
const starSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    message: { type: Schema.Types.ObjectId, ref: "Message", required: true },
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

starSchema.index({ user: 1, message: 1 }, { unique: true });
starSchema.index({ user: 1, createdAt: -1 });
starSchema.index({ message: 1 });

export const Star = model("Star", starSchema);
