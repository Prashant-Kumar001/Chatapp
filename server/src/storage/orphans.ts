import { Message } from "../models/Message";
import { Upload } from "../models/Upload";
import { releaseUploads } from "../utils/uploads";

/**
 * Deletes uploads that were never attached to a message (picked in the composer and then discarded, or the
 * send failed). Without this, abandoned files would sit in Cloudinary/disk forever.
 */
export async function purgeOrphanUploads(olderThanMs: number): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMs);
  const stale = await Upload.find({ createdAt: { $lt: cutoff } })
    .limit(200)
    .lean<
      {
        _id: unknown;
        storage?: "local" | "cloudinary";
        filename: string;
        resourceType?: "image" | "raw";
      }[]
    >();
  let removed = 0;
  for (const up of stale) {
    if (await Message.exists({ "attachment.upload": up._id } as never))
      continue;
    await releaseUploads([up]);
    removed++;
  }
  return removed;
}
