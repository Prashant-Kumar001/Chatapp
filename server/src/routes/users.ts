import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { config } from "../config";
import { requireAuth } from "../middleware/auth";
import { Conversation } from "../models/Conversation";
import { User } from "../models/User";
import { disconnectUser, emitToUsers } from "../socket/io";
import { broadcastPresence } from "../socket";
import { removeFile, saveFile } from "../storage";
import type { UserLean } from "../types";
import { forgetAuthState } from "../utils/authState";
import {
  emitConversationPatch,
  emitConversationStatus,
  emitUserUpdated,
} from "../utils/conversations";
import {
  HttpError,
  asyncHandler,
  escapeRegex,
  isObjectId,
} from "../utils/errors";
import { toSelfDTO, toUserDTO } from "../utils/serializers";
import { signToken } from "../utils/token";
import { IMAGE_TYPES } from "./uploads";

const router = Router();
router.use(requireAuth);

const param = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";

// Brute-force guard for anything that asks for the current password.
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { message: "Too many attempts, try again in a few minutes" },
});

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxAvatarBytes, files: 1 },
});

const loadSelf = async (id: string) => {
  const user = await User.findById(id).lean<UserLean>();
  if (!user) throw new HttpError(401, "Account no longer exists");
  return user;
};

// ---- search -----------------------------------------------------------------------------------------------------

// Search people to start a chat with. Hides yourself, deleted accounts, and anyone you or they blocked.
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const q =
      typeof req.query.q === "string" ? req.query.q.trim().slice(0, 40) : "";
    const rx = q ? new RegExp(escapeRegex(q), "i") : null;
    const me = await loadSelf(req.userId);

    const filter: Record<string, unknown> = {
      _id: { $ne: me._id, $nin: me.blocked ?? [] },
      deleted: { $ne: true },
      blocked: { $ne: me._id },
      ...(rx ? { $or: [{ username: rx }, { displayName: rx }] } : {}),
    };
    const users = await User.find(filter as never)
      .sort({ displayName: 1 })
      .limit(20)
      .lean<UserLean[]>();
    res.json(users.map(toUserDTO));
  }),
);

// ---- my profile -------------------------------------------------------------------------------------------------

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email("Enter a valid email address");
const profileSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, "Display name is required")
      .max(40, "Display name is too long")
      .optional(),
    bio: z
      .string()
      .trim()
      .max(160, "Bio can be at most 160 characters")
      .optional(),
    email: z.union([emailField, z.literal("")]).optional(),
    isPrivate: z.boolean().optional(),
    status: z
      .string()
      .trim()
      .max(60, "Status can be at most 60 characters")
      .optional(),
    hideLastSeen: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });

router.patch(
  "/me",
  asyncHandler(async (req, res) => {
    const body = profileSchema.parse(req.body);
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};

    if (body.displayName !== undefined) set.displayName = body.displayName;
    if (body.bio !== undefined) set.bio = body.bio;
    if (body.isPrivate !== undefined) set.isPrivate = body.isPrivate;
    if (body.status !== undefined) set.status = body.status;
    if (body.hideLastSeen !== undefined) set.hideLastSeen = body.hideLastSeen;
    if (body.email !== undefined) {
      if (body.email === "") unset.email = 1;
      else {
        if (
          await User.exists({ email: body.email, _id: { $ne: req.userId } })
        ) {
          throw new HttpError(
            409,
            "That email is already used by another account",
          );
        }
        set.email = body.email;
      }
    }

    await User.updateOne(
      { _id: req.userId },
      {
        ...(Object.keys(set).length ? { $set: set } : {}),
        ...(Object.keys(unset).length ? { $unset: unset } : {}),
      },
    );
    const user = await loadSelf(req.userId);
    res.json({ user: toSelfDTO(user) });
    const profileChanged =
      body.displayName !== undefined ||
      body.bio !== undefined ||
      body.isPrivate !== undefined ||
      body.status !== undefined ||
      body.hideLastSeen !== undefined;
    // Profile first, then presence, so peers never briefly see a stale last-seen time.
    if (profileChanged) {
      void emitUserUpdated(req.userId)
        .then(() =>
          body.hideLastSeen !== undefined
            ? broadcastPresence(req.userId)
            : undefined,
        )
        .catch(() => undefined);
    }
  }),
);

router.post(
  "/me/avatar",
  avatarUpload.single("file"),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new HttpError(400, "No image uploaded");
    const image = IMAGE_TYPES.find((t) => t.test(file.buffer));
    if (!image)
      throw new HttpError(400, "Please choose a PNG, JPEG, GIF or WebP image");

    const before = await loadSelf(req.userId);
    const stored = await saveFile({
      buffer: file.buffer,
      ext: image.ext,
      isImage: true,
      folder: "avatars",
    });
    await User.updateOne(
      { _id: req.userId },
      {
        avatarUrl: stored.url,
        avatarRef: {
          storage: stored.storage,
          filename: stored.filename,
          resourceType: stored.resourceType,
        },
      },
    );
    // The previous picture is no longer referenced anywhere.
    const old = (
      before as UserLean & {
        avatarRef?: {
          storage?: "local" | "cloudinary";
          filename: string;
          resourceType?: "image" | "raw";
        };
      }
    ).avatarRef;
    if (old) void removeFile(old);

    res.json({ user: toSelfDTO(await loadSelf(req.userId)) });
    void emitUserUpdated(req.userId).catch(() => undefined);
  }),
);

router.delete(
  "/me/avatar",
  asyncHandler(async (req, res) => {
    const before = (await loadSelf(req.userId)) as UserLean & {
      avatarRef?: {
        storage?: "local" | "cloudinary";
        filename: string;
        resourceType?: "image" | "raw";
      };
    };
    await User.updateOne(
      { _id: req.userId },
      { $unset: { avatarUrl: 1, avatarRef: 1 } },
    );
    if (before.avatarRef) void removeFile(before.avatarRef);
    res.json({ user: toSelfDTO(await loadSelf(req.userId)) });
    void emitUserUpdated(req.userId).catch(() => undefined);
  }),
);

// ---- password and account ---------------------------------------------------------------------------------------

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z
    .string()
    .min(6, "New password must be at least 6 characters")
    .max(100),
});

router.patch(
  "/me/password",
  passwordLimiter,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(
      req.body,
    );
    const user = await User.findById(req.userId).select("+passwordHash");
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new HttpError(400, "Your current password is incorrect");
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1; // every other device is signed out
    await user.save();
    forgetAuthState(req.userId);

    // This device stays signed in with a fresh token.
    res.json({
      token: signToken(user.id, user.tokenVersion),
      user: toSelfDTO(user.toObject() as unknown as UserLean),
    });
    // Kick sockets that still run on the old token; this device reconnects with the new one.
    disconnectUser(req.userId);
  }),
);

const deleteAccountSchema = z.object({
  password: z.string().min(1, "Enter your password to confirm"),
});

// Deleting keeps other people's chat history intact but turns the account into an anonymous "Deleted user".
router.delete(
  "/me",
  passwordLimiter,
  asyncHandler(async (req, res) => {
    const { password } = deleteAccountSchema.parse(req.body);
    const me = req.userId;
    const user = await User.findById(me).select("+passwordHash");
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new HttpError(400, "That password is incorrect");
    }

    const avatar = (
      user as unknown as {
        avatarRef?: {
          storage?: "local" | "cloudinary";
          filename: string;
          resourceType?: "image" | "raw";
        };
      }
    ).avatarRef;

    // Leave every group (handing over admin) so nobody is stuck with a ghost member who can't act.
    const groups = await Conversation.find({ isGroup: true, participants: me })
      .select("participants admin admins")
      .lean<
        {
          _id: { toString(): string };
          participants: { toString(): string }[];
          admin?: { toString(): string };
          admins?: { toString(): string }[];
        }[]
      >();
    for (const g of groups) {
      const remaining = g.participants.map(String).filter((id) => id !== me);
      const update: Record<string, unknown> = {
        $pull: { participants: me, admins: me },
      };
      if (g.admin?.toString() === me) {
        // Ownership goes to the longest-serving admin who's left, otherwise the longest-standing member.
        const heir =
          (g.admins ?? []).map(String).find((id) => remaining.includes(id)) ??
          remaining[0] ??
          null;
        update.$set = { admin: heir };
      }
      await Conversation.updateOne({ _id: g._id }, update);
      if (
        g.admin?.toString() === me &&
        update.$set &&
        (update.$set as { admin: string | null }).admin
      ) {
        await Conversation.updateOne(
          { _id: g._id },
          { $pull: { admins: (update.$set as { admin: string }).admin } },
        );
      }
      await emitConversationPatch(g._id.toString(), remaining);
    }

    // Pending requests from this person just disappear for the other side.
    const reachable = await Conversation.find({
      isGroup: false,
      participants: me,
    })
      .select("participants")
      .lean<{ participants: { toString(): string }[] }[]>();

    await User.updateOne(
      { _id: me },
      {
        $set: {
          deleted: true,
          displayName: "Deleted user",
          username: `deleted_${me.slice(-10)}`,
          bio: "",
          isPrivate: false,
          blocked: [],
          passwordHash: await bcrypt.hash(randomBytes(16).toString("hex"), 4),
        },
        $unset: {
          email: 1,
          avatarUrl: 1,
          avatarRef: 1,
          resetTokenHash: 1,
          resetTokenExpires: 1,
        },
        $inc: { tokenVersion: 1 },
      },
    );
    forgetAuthState(me);
    if (avatar) void removeFile(avatar);

    res.json({ ok: true });

    const audience = new Set<string>();
    for (const c of reachable)
      for (const p of c.participants) audience.add(p.toString());
    audience.delete(me);
    const dto = toUserDTO((await User.findById(me).lean<UserLean>())!);
    emitToUsers(audience, "user:updated", dto);
    disconnectUser(me);
  }),
);

// ---- blocking ---------------------------------------------------------------------------------------------------

router.get(
  "/blocked",
  asyncHandler(async (req, res) => {
    const me = await loadSelf(req.userId);
    const users = await User.find({ _id: { $in: me.blocked ?? [] } }).lean<
      UserLean[]
    >();
    res.json(users.map(toUserDTO));
  }),
);

router.post(
  "/:id/block",
  asyncHandler(async (req, res) => {
    const me = req.userId;
    const target = param(req.params.id);
    if (!isObjectId(target)) throw new HttpError(404, "User not found");
    if (target === me) throw new HttpError(400, "You can't block yourself");
    if (!(await User.exists({ _id: target, deleted: { $ne: true } })))
      throw new HttpError(404, "User not found");

    await User.updateOne({ _id: me }, { $addToSet: { blocked: target } });

    // A request they sent me that I hadn't answered is declined along with the block.
    const directKey = [me, target].sort().join(":");
    const dm = await Conversation.findOne({
      directKey,
      status: "pending",
    }).select("participants requester status");
    if (dm && dm.requester?.toString() === target) {
      await Conversation.updateOne({ _id: dm._id }, { status: "declined" });
      emitConversationStatus(
        {
          _id: dm._id,
          participants: dm.participants,
          requester: dm.requester ?? undefined,
        },
        "declined",
      );
    }

    emitToUsers([me], "block:update", { userId: target, blocked: true });
    res.json({ ok: true });
  }),
);

router.delete(
  "/:id/block",
  asyncHandler(async (req, res) => {
    const target = param(req.params.id);
    if (!isObjectId(target)) throw new HttpError(404, "User not found");
    await User.updateOne({ _id: req.userId }, { $pull: { blocked: target } });
    emitToUsers([req.userId], "block:update", {
      userId: target,
      blocked: false,
    });
    res.json({ ok: true });
  }),
);

export default router;
