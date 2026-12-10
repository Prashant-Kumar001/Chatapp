import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import mongoose from "mongoose";
import { config } from "./config";
import { errorHandler } from "./middleware/error";
import authRoutes from "./routes/auth";
import conversationRoutes from "./routes/conversations";
import uploadRoutes, {
  AUDIO_EXTS,
  AUDIO_TYPES,
  IMAGE_EXTS,
} from "./routes/uploads";
import pushRoutes from "./routes/push";
import reportRoutes from "./routes/reports";
import searchRoutes from "./routes/search";
import starRoutes from "./routes/stars";
import userRoutes from "./routes/users";
import { initSocket } from "./socket";
import { purgeOrphanUploads } from "./storage/orphans";

async function main() {
  const app = express();
  if (config.isProd) app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          // blob: lets the composer preview images the user is about to send.
          "img-src": ["'self'", "data:", "blob:", "https://res.cloudinary.com"],
          // voice messages
          "media-src": ["'self'", "https://res.cloudinary.com"],
        },
      },
    }),
  );
  app.use(cors({ origin: config.clientOrigins, credentials: true }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, db: mongoose.connection.readyState === 1 });
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      message: "Too many attempts, please try again in a few minutes",
    },
  });

  // Reset links are emailed, so keep strangers from using the endpoint to flood someone's inbox.
  const resetLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 8,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many reset attempts, please try again later" },
  });
  app.use("/api/auth/forgot", resetLimiter);
  app.use("/api/auth/reset", resetLimiter);
  app.use("/api/auth", authLimiter, authRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/stars", starRoutes);
  app.use("/api/push", pushRoutes);
  app.use(
    "/api/reports",
    rateLimit({
      windowMs: 60 * 60 * 1000,
      limit: 60,
      message: { message: "Too many reports, please try again later" },
    }),
    reportRoutes,
  );
  app.use(
    "/api/search",
    rateLimit({
      windowMs: 60 * 1000,
      limit: 60,
      message: { message: "Too many searches, slow down a little" },
    }),
    searchRoutes,
  );
  app.use(
    "/api/uploads",
    rateLimit({
      windowMs: 60 * 1000,
      limit: 30,
      message: { message: "Too many uploads, slow down a little" },
    }),
    uploadRoutes,
  );
  app.use("/api/conversations", conversationRoutes);
  app.use("/api", (_req, res) => {
    res.status(404).json({ message: "Not found" });
  });

  // Uploads have unguessable names. Anything that isn't a verified image is forced to download
  // as an opaque binary so an uploaded HTML/SVG file can never run in this origin.
  app.use(
    "/uploads",
    express.static(config.uploadDir, {
      index: false,
      dotfiles: "deny",
      maxAge: "30d",
      immutable: true,
      setHeaders(res, filePath) {
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        const ext = path.extname(filePath).toLowerCase();
        if (AUDIO_EXTS.has(ext)) {
          // Verified voice notes play inline with their real audio type (never anything that can script).
          res.setHeader(
            "Content-Type",
            AUDIO_TYPES.find((t) => t.ext === ext)!.mime,
          );
        } else if (!IMAGE_EXTS.has(ext)) {
          res.setHeader("Content-Type", "application/octet-stream");
          res.setHeader("Content-Disposition", "attachment");
        }
      },
    }),
  );

  // A missing upload must be a real 404, not the SPA fallback page below.
  app.use("/uploads", (_req, res) => {
    res.status(404).end();
  });

  // In production the built React app is served by this same server.
  const clientDist = path.resolve(__dirname, "../../client/dist");
  if (fs.existsSync(path.join(clientDist, "index.html"))) {
    app.use(express.static(clientDist));
    app.use((req, res, next) => {
      if (req.method !== "GET") return next();
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  app.use(errorHandler);

  await mongoose.connect(config.mongoUri);
  console.log(
    `MongoDB connected (${mongoose.connection.host}/${mongoose.connection.name})`,
  );

  const server = http.createServer(app);
  initSocket(server);
  server.listen(config.port, () => {
    console.log(`API + realtime listening on http://localhost:${config.port}`);
  });

  // Files that were uploaded but never attached to a message are removed after a day.
  const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;
  const sweep = () =>
    purgeOrphanUploads(ORPHAN_AGE_MS)
      .then(
        (n) =>
          n > 0 && console.log(`[storage] removed ${n} unattached upload(s)`),
      )
      .catch((err) =>
        console.error(
          "[storage] orphan sweep failed:",
          err instanceof Error ? err.message : err,
        ),
      );
  setTimeout(sweep, 30_000).unref();
  setInterval(sweep, 60 * 60 * 1000).unref();

  const shutdown = (signal: string) => {
    console.log(`\n${signal} received, shutting down…`);
    server.close(() => {
      void mongoose.disconnect().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
