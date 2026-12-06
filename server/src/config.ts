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
  clientOrigins: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
};
