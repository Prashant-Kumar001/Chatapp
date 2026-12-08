import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { config } from "../config";
import { requireAuth } from "../middleware/auth";
import { Upload } from "../models/Upload";
import { saveFile } from "../storage";
import { HttpError, asyncHandler } from "../utils/errors";

/** Only formats we can positively identify from their first bytes are treated as images. */
export const IMAGE_TYPES = [
  {
    ext: ".png",
    mime: "image/png",
    test: (b: Buffer) =>
      b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  },
  {
    ext: ".jpg",
    mime: "image/jpeg",
    test: (b: Buffer) =>
      b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  },
  {
    ext: ".gif",
    mime: "image/gif",
    test: (b: Buffer) => b.subarray(0, 4).toString("latin1") === "GIF8",
  },
  {
    ext: ".webp",
    mime: "image/webp",
    test: (b: Buffer) =>
      b.subarray(0, 4).toString("latin1") === "RIFF" &&
      b.subarray(8, 12).toString("latin1") === "WEBP",
  },
] as const;
export const IMAGE_EXTS = new Set<string>(IMAGE_TYPES.map((t) => t.ext));

/** Multer decodes names as latin1; restore UTF-8, drop paths and control characters. */
function cleanName(raw: string) {
  const utf8 = Buffer.from(raw, "latin1").toString("utf8");
  const base = utf8.split(/[\\/]/).pop() ?? "file";
  // eslint-disable-next-line no-control-regex
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 120);
  return cleaned || "file";
}

function safeExt(name: string) {
  const ext = path.extname(name).toLowerCase();
  // Image-looking extensions are only ever assigned after the content is verified.
  if (!/^\.[a-z0-9]{1,8}$/.test(ext) || IMAGE_EXTS.has(ext)) return ".bin";
  return ext;
}

// Held in memory (10 MB cap, 30 uploads/min per IP) so the same code path serves disk and Cloudinary.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1 },
});

const router = Router();

router.post(
  "/",
  requireAuth,
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new HttpError(400, "No file uploaded");

    const image = IMAGE_TYPES.find((t) => t.test(file.buffer));
    // Name the file after what it actually is, never after what the uploader claimed.
    const stored = await saveFile({
      buffer: file.buffer,
      ext: image ? image.ext : safeExt(file.originalname),
      isImage: Boolean(image),
    });

    const name = cleanName(file.originalname);
    const doc = await Upload.create({
      owner: req.userId,
      ...stored,
      name,
      size: file.size,
      mime: image?.mime ?? "application/octet-stream",
      kind: image ? "image" : "file",
    });

    res.status(201).json({
      id: doc.id,
      url: stored.url,
      name,
      size: file.size,
      mime: doc.mime,
      kind: doc.kind,
    });
  }),
);

export default router;
