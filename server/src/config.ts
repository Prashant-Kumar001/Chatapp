import "dotenv/config";
import path from "node:path";

const isProd = process.env.NODE_ENV === "production";

if (isProd && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set when NODE_ENV=production");
}

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 5000),
  mongoUri: process.env.MONGO_URI ?? "mongodb://127.0.0.1:27017/mern-chat",
  jwtSecret: process.env.JWT_SECRET ?? "dev-only-secret-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  // When set (cloudinary://API_KEY:API_SECRET@CLOUD_NAME) uploads go to Cloudinary; otherwise they are
  // written to uploadDir on local disk, which is fine for development.
  cloudinaryUrl: process.env.CLOUDINARY_URL?.trim() || undefined,
  cloudinaryFolder: process.env.CLOUDINARY_FOLDER?.trim() || "chatter",
  // Local-disk driver only (server/uploads by default). Mount a volume on it in production.
  uploadDir: process.env.UPLOAD_DIR ?? path.resolve(__dirname, "../uploads"),
  maxUploadBytes: 10 * 1024 * 1024,
  maxAvatarBytes: 5 * 1024 * 1024,
  // Password-reset email. With RESEND_API_KEY set, mail goes out through Resend's HTTPS API (SMTP is blocked on
  // many free hosts); without it the reset link is printed to the server log, which is enough for development.
  resendApiKey: process.env.RESEND_API_KEY?.trim() || undefined,
  mailFrom: process.env.MAIL_FROM?.trim() || "Chatter <onboarding@resend.dev>",
  // Public URL of the web app, used in emailed links. Defaults to the first allowed client origin.
  appUrl: (
    process.env.APP_URL ??
    process.env.CLIENT_ORIGIN?.split(",")[0] ??
    "http://localhost:5173"
  )
    .trim()
    .replace(/\/$/, ""),
  // Usernames (comma separated) allowed to open the report review queue, e.g. ADMIN_USERNAMES=alice,bob
  adminUsernames: (process.env.ADMIN_USERNAMES ?? "")
    .split(",")
    .map((n) => n.trim().toLowerCase())
    .filter(Boolean),
  // Web push (notifications when the app is closed). Generate keys once with `npx web-push generate-vapid-keys`.
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY?.trim() || undefined,
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY?.trim() || undefined,
  vapidSubject: process.env.VAPID_SUBJECT?.trim() || undefined, // mailto:you@example.com or an https URL
  clientOrigins: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
};
