import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { User } from "../models/User";
import type { UserLean } from "../types";
import { HttpError, asyncHandler } from "../utils/errors";
import { toUserDTO } from "../utils/serializers";
import { signToken } from "../utils/token";

const router = Router();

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

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await User.create({
      username: body.username,
      displayName: body.displayName,
      passwordHash,
    });

    res.status(201).json({
      token: signToken(user.id),
      user: toUserDTO(user.toObject() as unknown as UserLean),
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
    const ok = user
      ? await bcrypt.compare(body.password, user.passwordHash)
      : false;
    if (!user || !ok) throw new HttpError(401, "Invalid username or password");

    res.json({
      token: signToken(user.id),
      user: toUserDTO(user.toObject() as unknown as UserLean),
    });
  }),
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.userId).lean<UserLean>();
    console.log("user", user)
    if (!user) throw new HttpError(401, "Account no longer exists");
    res.json({ user: toUserDTO(user) });
  }),
);

export default router;
