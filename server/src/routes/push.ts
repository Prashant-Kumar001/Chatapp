import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { PushSubscription } from "../models/PushSubscription";
import { asyncHandler } from "../utils/errors";
import { pushEnabled } from "../utils/push";
import { config } from "../config";

const router = Router();
router.use(requireAuth);

const subSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(1).max(300),
    auth: z.string().min(1).max(100),
  }),
  muted: z.array(z.string().max(40)).max(500).optional(),
});

// The browser needs this public key to create a subscription. null = push isn't set up on this server.
router.get("/key", (_req, res) => {
  res.json({ publicKey: pushEnabled ? (config.vapidPublicKey ?? null) : null });
});

// Save (or move to this account) the current browser's subscription.
router.post(
  "/subscribe",
  asyncHandler(async (req, res) => {
    const body = subSchema.parse(req.body);
    await PushSubscription.updateOne(
      { endpoint: body.endpoint },
      { $set: { user: req.userId, keys: body.keys, muted: body.muted ?? [] } },
      { upsert: true },
    );
    res.status(201).json({ ok: true });
  }),
);

router.put(
  "/muted",
  asyncHandler(async (req, res) => {
    const { endpoint, muted } = z
      .object({
        endpoint: z.string().url().max(2000),
        muted: z.array(z.string().max(40)).max(500),
      })
      .parse(req.body);
    await PushSubscription.updateOne({ endpoint, user: req.userId } as never, {
      $set: { muted },
    });
    res.json({ ok: true });
  }),
);

router.delete(
  "/subscribe",
  asyncHandler(async (req, res) => {
    const { endpoint } = z
      .object({ endpoint: z.string().url().max(2000) })
      .parse(req.body);
    await PushSubscription.deleteOne({ endpoint, user: req.userId } as never);
    res.json({ ok: true });
  }),
);

export default router;
