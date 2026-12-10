import { Schema, model } from "mongoose";

const attachmentSchema = new Schema(
  {
    upload: { type: Schema.Types.ObjectId, ref: "Upload", required: true },
    url: { type: String, required: true },
    name: { type: String, required: true },
    size: { type: Number, required: true },
    mime: { type: String, required: true },
    kind: { type: String, enum: ["image", "file", "audio"], required: true },
    duration: { type: Number }, // seconds, voice messages only
  },
  { _id: false },
);

const reactionSchema = new Schema(
  {
    emoji: { type: String, required: true, maxlength: 16 },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { _id: false },
);

const messageSchema = new Schema(
  {
    conversation: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
    },
    sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // Blanked out when the message is deleted; length is validated at the API layer.
    content: { type: String, default: "", maxlength: 4000 },
    readBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
    deleted: { type: Boolean, default: false },
    edited: { type: Boolean, default: false },
    // "Ann added Bob", "Cat left the group"… rendered as a centred notice, never counted as unread.
    system: { type: Boolean, default: false },
    replyTo: { type: Schema.Types.ObjectId, ref: "Message", default: null },
    // Copied from another chat ("Forwarded" label). Forwards never carry replies, reactions or mentions.
    forwarded: { type: Boolean, default: false },
    // Group members named with @username (validated against the member list when sending).
    mentions: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    reactions: { type: [reactionSchema], default: [] },
    attachment: { type: attachmentSchema, default: undefined },
  },
  { timestamps: true },
);

messageSchema.index({ conversation: 1, _id: -1 });
messageSchema.index({ conversation: 1, sender: 1, readBy: 1 });
messageSchema.index({ conversation: 1, mentions: 1 });

export const Message = model("Message", messageSchema);
