import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config";
import { requireAuth } from "../middleware/auth";
import { User } from "../models/User";
import type { UserLean } from "../types";
import { forgetAuthState } from "../utils/authState";
import { HttpError, asyncHandler } from "../utils/errors";
import { resetPasswordMail, sendMail } from "../utils/mailer";
import { toSelfDTO } from "../utils/serializers";
import { signToken } from "../utils/token";

const router = Router();

const RESET_MINUTES = 30;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email("Enter a valid email address");

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9_]{3,24}$/,
      "Username must be 3–24 characters: letters, numbers or underscores",
    ),
  displayName: z
    .string()
    .trim()
    .min(1, "Display name is required")
    .max(40, "Display name is too long"),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(100),
  // Optional, but without one a forgotten password can't be recovered.
  email: z.union([emailField, z.literal("")]).optional(),
});

const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const body = registerSchema.parse(req.body);

    if (await User.exists({ username: body.username })) {
      throw new HttpError(409, "That username is already taken");
    }
    if (body.email && (await User.exists({ email: body.email }))) {
      throw new HttpError(409, "That email is already used by another account");
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await User.create({
      username: body.username,
      displayName: body.displayName,
      passwordHash,
      ...(body.email ? { email: body.email } : {}),
    });

    res.status(201).json({
      token: signToken(user.id, user.tokenVersion ?? 0),
      user: toSelfDTO(user.toObject() as unknown as UserLean),
    });
  }),
);

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);

    const user = await User.findOne({ username: body.username }).select(
      "+passwordHash",
    );
    const ok =
      user && !user.deleted
        ? await bcrypt.compare(body.password, user.passwordHash)
        : false;
    if (!user || !ok) throw new HttpError(401, "Invalid username or password");

    res.json({
      token: signToken(user.id, user.tokenVersion ?? 0),
      user: toSelfDTO(user.toObject() as unknown as UserLean),
    });
  }),
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.userId).lean<UserLean>();
    if (!user) throw new HttpError(401, "Account no longer exists");
    res.json({ user: toSelfDTO(user) });
  }),
);

// ---- password reset by email ----------------------------------------------------------------------------------

const forgotSchema = z.object({
  identifier: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Enter your username or email")
    .max(254),
});

// Always answers the same way, so it can't be used to discover which usernames or emails exist.
router.post(
  "/forgot",
  asyncHandler(async (req, res) => {
    const { identifier } = forgotSchema.parse(req.body);
    const reply = {
      ok: true,
      message:
        "If that account has an email on file, a reset link is on its way.",
    };

    const user = await User.findOne({
      $or: [{ username: identifier }, { email: identifier }],
    }).lean<UserLean>();
    if (!user || user.deleted || !user.email) {
      res.json(reply);
      return;
    }

    const raw = randomBytes(32).toString("hex");
    await User.updateOne(
      { _id: user._id },
      {
        resetTokenHash: sha256(raw),
        resetTokenExpires: new Date(Date.now() + RESET_MINUTES * 60_000),
      },
    );

    const link = `${config.appUrl}/reset-password?token=${raw}`;
    // Sending can be slow or fail; the visitor gets the same answer either way.
    sendMail({
      to: user.email,
      ...resetPasswordMail(user.displayName, link, RESET_MINUTES),
    }).catch((err) =>
      console.error(
        "[mail] could not send reset email:",
        err instanceof Error ? err.message : err,
      ),
    );
    res.json(reply);
  }),
);

const resetSchema = z.object({
  token: z.string().min(20).max(200),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(100),
});

router.post(
  "/reset",
  asyncHandler(async (req, res) => {
    const { token, password } = resetSchema.parse(req.body);

    const user = await User.findOne({
      resetTokenHash: sha256(token),
      resetTokenExpires: { $gt: new Date() },
    }).select("+resetTokenHash +resetTokenExpires");
    if (!user || user.deleted)
      throw new HttpError(
        400,
        "This reset link is invalid or has expired. Request a new one.",
      );

    user.passwordHash = await bcrypt.hash(password, 10);
    user.resetTokenHash = undefined;
    user.resetTokenExpires = undefined;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1; // signs out every existing session
    await user.save();
    forgetAuthState(user.id);

    res.json({ ok: true });
  }),
);

export default router;
