import { Upload } from "../models/Upload";
import { removeFile } from "../storage";

type Doc = {
  _id?: unknown;
  storage?: "local" | "cloudinary";
  filename: string;
  resourceType?: "image" | "raw";
};

/**
 * Forwarding gives a message its own Upload row that points at the same stored file, so a file may only be
 * erased once no other Upload row uses it. Deletes the given rows, then removes each file nobody else needs.
 */
export async function releaseUploads(docs: Doc[]) {
  const ids = docs.flatMap((d) => (d._id ? [d._id] : []));
  if (ids.length) await Upload.deleteMany({ _id: { $in: ids } });
  const seen = new Set<string>();
  for (const d of docs) {
    if (seen.has(d.filename)) continue;
    seen.add(d.filename);
    if (await Upload.exists({ filename: d.filename })) continue;
    await removeFile(d);
  }
}
