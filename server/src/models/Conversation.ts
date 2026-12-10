import { Schema, model } from "mongoose";

const conversationSchema = new Schema(
  {
    isGroup: { type: Boolean, default: false },
    name: { type: String, trim: true, maxlength: 60 },
    participants: [
      { type: Schema.Types.ObjectId, ref: "User", required: true },
    ],
    // `admin` is the group owner (creator, or whoever inherited it); `admins` are the extra admins they or other admins promoted.
    admin: { type: Schema.Types.ObjectId, ref: "User" },
    admins: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
    // Group personalisation: description, photo, and an "only admins can send" announcement mode.
    description: { type: String, trim: true, maxlength: 200, default: "" },
    avatarUrl: { type: String },
    avatarRef: {
      type: new Schema(
        {
          storage: {
            type: String,
            enum: ["local", "cloudinary"],
            default: "local",
          },
          filename: { type: String, required: true },
          resourceType: { type: String, enum: ["image", "raw"] },
        },
        { _id: false },
      ),
    },
    onlyAdminsMessage: { type: Boolean, default: false },
    // Unguessable token for the group's invite link; only admins ever see it. Unset = no active link.
    inviteCode: { type: String, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    lastMessage: { type: Schema.Types.ObjectId, ref: "Message", default: null },
    // 1:1 chats with a private account start as "pending": the requester may send one intro message
    // until the other person accepts ("active") or declines ("declined"). Missing means "active".
    status: {
      type: String,
      enum: ["active", "pending", "declined"],
      default: "active",
    },
    requester: { type: Schema.Types.ObjectId, ref: "User" },
    // Up to 3 pinned messages, shown in a bar at the top of the chat.
    pinned: {
      type: [
        new Schema(
          {
            message: {
              type: Schema.Types.ObjectId,
              ref: "Message",
              required: true,
            },
            by: { type: Schema.Types.ObjectId, ref: "User", required: true },
            at: { type: Date, default: Date.now },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    // Sorted "idA:idB" for 1:1 chats so a pair of users can only ever have one.
    directKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true },
);

conversationSchema.index({ participants: 1, updatedAt: -1 });

export const Conversation = model("Conversation", conversationSchema);
