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
  if (
    !/^\.[a-z0-9]{1,8}$/.test(ext) ||
    IMAGE_EXTS.has(ext) ||
    AUDIO_EXTS.has(ext)
  )
    return ".bin";
  return ext;
}

// Held in memory (10 MB cap, 30 uploads/min per IP) so the same code path serves disk and Cloudinary.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1 },
});

/** Voice notes: only containers a browser's MediaRecorder produces, identified by their first bytes. */
export const AUDIO_TYPES = [
  {
    ext: ".webm",
    mime: "audio/webm",
    test: (b: Buffer) =>
      b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
  },
  {
    ext: ".ogg",
    mime: "audio/ogg",
    test: (b: Buffer) => b.subarray(0, 4).toString("latin1") === "OggS",
  },
  {
    ext: ".m4a",
    mime: "audio/mp4",
    test: (b: Buffer) => b.subarray(4, 8).toString("latin1") === "ftyp",
  },
  {
    ext: ".mp3",
    mime: "audio/mpeg",
    test: (b: Buffer) =>
      b.subarray(0, 3).toString("latin1") === "ID3" ||
      (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0),
  },
  {
    ext: ".wav",
    mime: "audio/wav",
    test: (b: Buffer) =>
      b.subarray(0, 4).toString("latin1") === "RIFF" &&
      b.subarray(8, 12).toString("latin1") === "WAVE",
  },
] as const;
export const AUDIO_EXTS = new Set<string>(AUDIO_TYPES.map((t) => t.ext));
export const MAX_VOICE_SECONDS = 10 * 60;

const voiceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const router = Router();

router.post(
  "/voice",
  requireAuth,
  voiceUpload.single("file"),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new HttpError(400, "No recording uploaded");
    const type = AUDIO_TYPES.find((t) => t.test(file.buffer));
    if (!type)
      throw new HttpError(400, "That isn't a supported audio recording");
    const seconds = Number(req.body?.duration);
    const duration = Number.isFinite(seconds)
      ? Math.min(Math.max(Math.round(seconds), 0), MAX_VOICE_SECONDS)
      : 0;
    if (duration > MAX_VOICE_SECONDS)
      throw new HttpError(400, "Voice messages can be up to 10 minutes");

    const stored = await saveFile({
      buffer: file.buffer,
      ext: type.ext,
      isImage: false,
    });
    const name = `Voice message${type.ext}`;
    const doc = await Upload.create({
      owner: req.userId,
      ...stored,
      name,
      size: file.size,
      mime: type.mime,
      kind: "audio",
      duration,
    });
    res
      .status(201)
      .json({
        id: doc.id,
        url: stored.url,
        name,
        size: file.size,
        mime: doc.mime,
        kind: "audio",
        duration,
      });
  }),
);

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
