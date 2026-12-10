import { Schema, model } from "mongoose";

const uploadSchema = new Schema(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    storage: { type: String, enum: ["local", "cloudinary"], default: "local" },
    filename: { type: String, required: true }, // random name on disk (local) or Cloudinary public id
    url: { type: String, required: true }, // path (/uploads/x) for local, absolute https URL for Cloudinary
    resourceType: { type: String, enum: ["image", "raw"] }, // Cloudinary only, needed to delete the asset
    name: { type: String, required: true }, // original, sanitised name shown to people
    size: { type: Number, required: true },
    mime: { type: String, required: true },
    kind: { type: String, enum: ["image", "file", "audio"], required: true },
    duration: { type: Number }, // seconds, voice messages only
  },
  { timestamps: true },
);

export const Upload = model("Upload", uploadSchema);
