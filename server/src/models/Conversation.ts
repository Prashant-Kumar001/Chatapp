import { Schema, model } from "mongoose";

const conversationSchema = new Schema(
  {
    isGroup: { type: Boolean, default: false },
    name: { type: String, trim: true, maxlength: 60 },
    participants: [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
    admin: { type: Schema.Types.ObjectId, ref: "User" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    lastMessage: { type: Schema.Types.ObjectId, ref: "Message", default: null },
    // 1:1 chats with a private account start as "pending": the requester may send one intro message
    // until the other person accepts ("active") or declines ("declined"). Missing means "active".
    status: { type: String, enum: ["active", "pending", "declined"], default: "active" },
    requester: { type: Schema.Types.ObjectId, ref: "User" },
    // Sorted "idA:idB" for 1:1 chats so a pair of users can only ever have one.
    directKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true },
);

conversationSchema.index({ participants: 1, updatedAt: -1 });

export const Conversation = model("Conversation", conversationSchema);
