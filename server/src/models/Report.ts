import { Schema, model } from "mongoose";

export const REPORT_REASONS = [
  "spam",
  "harassment",
  "inappropriate",
  "impersonation",
  "other",
] as const;

const reportSchema = new Schema(
  {
    reporter: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    target: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, trim: true, maxlength: 500, default: "" },
    // Reporting a message keeps a copy of what it said, so the evidence survives the sender deleting it.
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation" },
    message: { type: Schema.Types.ObjectId, ref: "Message" },
    messageText: { type: String, maxlength: 1000 },
    status: {
      type: String,
      enum: ["open", "actioned", "dismissed"],
      default: "open",
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    note: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

export const Report = model("Report", reportSchema);
