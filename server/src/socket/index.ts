import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { config } from "../config";
import { Conversation } from "../models/Conversation";
import { User } from "../models/User";
import type { ConversationMembers } from "../types";
import { isObjectId } from "../utils/errors";
import { authenticate } from "../utils/authState";
import { emitToUsers, setIO, userRoom } from "./io";

/** userId -> number of open sockets (a user may have several tabs). */
const connections = new Map<string, number>();

export function initSocket(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    cors: { origin: config.clientOrigins, credentials: true },
  });
  setIO(io);

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string") return next(new Error("Unauthorized"));
    authenticate(token)
      .then((userId) => {
        socket.data.userId = userId;
        next();
      })
      .catch(() => next(new Error("Unauthorized")));
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(userRoom(userId));

    const count = (connections.get(userId) ?? 0) + 1;
    connections.set(userId, count);
    if (count === 1) io.emit("presence:update", { userId, online: true });

    // Tell the newcomer who is online right now.
    socket.emit("presence:list", [...connections.keys()]);

    socket.on("typing", async (payload: unknown) => {
      try {
        const { conversationId, isTyping } = (payload ?? {}) as {
          conversationId?: unknown;
          isTyping?: unknown;
        };
        if (!isObjectId(conversationId)) return;

        const conv = await Conversation.findOne({
          _id: conversationId,
          participants: userId,
        })
          .select("participants isGroup")
          .lean<ConversationMembers>();
        if (!conv) return;

        emitToUsers(
          conv.participants.map(String),
          "typing",
          { conversationId, userId, isTyping: Boolean(isTyping) },
          userId,
        );
      } catch (err) {
        console.error("typing handler failed", err);
      }
    });

    socket.on("disconnect", async () => {
      const remaining = (connections.get(userId) ?? 1) - 1;
      if (remaining > 0) {
        connections.set(userId, remaining);
        return;
      }
      connections.delete(userId);
      const lastSeen = new Date();
      try {
        await User.updateOne({ _id: userId }, { lastSeen });
      } catch (err) {
        console.error("failed to persist lastSeen", err);
      }
      io.emit("presence:update", { userId, online: false, lastSeen: lastSeen.toISOString() });
    });
  });

  return io;
}
