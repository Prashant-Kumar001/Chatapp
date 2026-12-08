import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import { config } from "../config";

export interface StoredFile {
  storage: "local" | "cloudinary";
  /** Random name on disk (local) or Cloudinary public id. */
  filename: string;
  /** Local: `/uploads/<name>` (served by this API). Cloudinary: absolute https URL. */
  url: string;
  resourceType?: "image" | "raw";
}

export interface StoredRef {
  storage?: "local" | "cloudinary";
  filename: string;
  resourceType?: "image" | "raw";
}

export interface SaveInput {
  buffer: Buffer;
  /** Verified extension for images (".png"), or a sanitised extension / ".bin" for anything else. */
  ext: string;
  isImage: boolean;
  /** Optional sub-folder inside the Cloudinary folder, e.g. "avatars". */
  folder?: string;
}

export const useCloudinary = Boolean(config.cloudinaryUrl);

if (useCloudinary) {
  if (!config.cloudinaryUrl!.startsWith("cloudinary://")) {
    throw new Error(
      "CLOUDINARY_URL must look like cloudinary://API_KEY:API_SECRET@CLOUD_NAME",
    );
  }
  // The SDK reads CLOUDINARY_URL itself; secure forces https delivery URLs.
  cloudinary.config({ secure: true });
} else {
  fs.mkdirSync(config.uploadDir, { recursive: true });
  if (config.isProd) {
    console.warn(
      "[storage] CLOUDINARY_URL is not set: uploads go to local disk, which is lost on redeploy on most hosts.",
    );
  }
}

const randomName = () => randomBytes(16).toString("hex");

export async function saveFile({
  buffer,
  ext,
  isImage,
  folder,
}: SaveInput): Promise<StoredFile> {
  const id = randomName();

  if (!useCloudinary) {
    const filename = id + ext;
    await fs.promises.writeFile(path.join(config.uploadDir, filename), buffer, {
      flag: "wx",
    });
    return { storage: "local", filename, url: `/uploads/${filename}` };
  }

  // Images get a plain public id (Cloudinary adds the format). Everything else is stored as a "raw" asset,
  // whose public id must carry the extension so the delivery URL ends in it.
  const resourceType = isImage ? "image" : "raw";
  const publicId = `${config.cloudinaryFolder}${folder ? `/${folder}` : ""}/${isImage ? id : id + ext}`;
  const result = await new Promise<{ secure_url: string; public_id: string }>(
    (resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          public_id: publicId,
          resource_type: resourceType,
          overwrite: false,
          unique_filename: false,
          use_filename: false,
        },
        (err, res) =>
          err || !res
            ? reject(err ?? new Error("Cloudinary returned no result"))
            : resolve(res),
      );
      stream.end(buffer);
    },
  );
  return {
    storage: "cloudinary",
    filename: result.public_id,
    url: result.secure_url,
    resourceType,
  };
}

/** Best effort: callers have already removed the message, so a failure here only leaves an orphan behind. */
export async function removeFile(ref: StoredRef): Promise<void> {
  try {
    if (ref.storage === "cloudinary") {
      if (!useCloudinary) return; // can't reach it without credentials
      await cloudinary.uploader.destroy(ref.filename, {
        resource_type: ref.resourceType ?? "image",
        invalidate: true,
      });
    } else {
      await fs.promises.rm(
        path.join(config.uploadDir, path.basename(ref.filename)),
        { force: true },
      );
    }
  } catch (err) {
    console.error(
      "[storage] could not delete",
      ref.filename,
      err instanceof Error ? err.message : err,
    );
  }
}
