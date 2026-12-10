import { Schema, model } from "mongoose";

// One row per browser/device that turned on notifications. The endpoint is the device's unique push address.
const pushSubscriptionSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    // Chats muted on this device, so the server doesn't wake a phone for them.
    muted: { type: [String], default: [] },
  },
  { timestamps: true },
);

export const PushSubscription = model(
  "PushSubscription",
  pushSubscriptionSchema,
);
