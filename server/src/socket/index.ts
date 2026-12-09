import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { config } from "../config";
import { Conversation } from "../models/Conversation";
import { User } from "../models/User";
import type { ConversationMembers } from "../types";
import { isObjectId } from "../utils/errors";
import { authenticate } from "../utils/authState";
import {
  connectedUserIds,
  connectionCount,
  emitToUsers,
  getIO,
  setConnectionCount,
  setIO,
  userRoom,
} from "./io";

/** People who chose to hide when they're online / last seen. */
async function hiddenAmong(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await User.find({
    _id: { $in: ids },
    hideLastSeen: true,
  } as never)
    .select("_id")
    .lean<{ _id: { toString(): string } }[]>();
  return new Set(rows.map((r) => r._id.toString()));
}

/**
 * Re-announces one person's presence to everyone, honouring their "hide last seen" setting.
 * Hidden people always look offline with no last-seen time.
 */
export async function broadcastPresence(userId: string) {
  const user = await User.findById(userId)
    .select("hideLastSeen lastSeen")
    .lean<{ hideLastSeen?: boolean; lastSeen?: Date }>();
  if (!user) return;
  const io = getIO();
  if (user.hideLastSeen) io.emit("presence:update", { userId, online: false });
  else if (connectionCount(userId) > 0)
    io.emit("presence:update", { userId, online: true });
  else
    io.emit("presence:update", {
      userId,
      online: false,
      lastSeen: user.lastSeen?.toISOString(),
    });
}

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

    const count = connectionCount(userId) + 1;
    setConnectionCount(userId, count);
    if (count === 1) {
      hiddenAmong([userId])
        .then((hidden) => {
          if (!hidden.has(userId))
            io.emit("presence:update", { userId, online: true });
        })
        .catch((err) => console.error("presence announce failed", err));
    }

    // Tell the newcomer who is online right now (minus anyone hiding it). Their own tabs always see them online.
    const online = connectedUserIds();
    hiddenAmong(online)
      .then((hidden) =>
        socket.emit(
          "presence:list",
          online.filter((id) => id === userId || !hidden.has(id)),
        ),
      )
      .catch(() => socket.emit("presence:list", [userId]));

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
      const remaining = connectionCount(userId) - 1;
      if (remaining > 0) {
        setConnectionCount(userId, remaining);
        return;
      }
      setConnectionCount(userId, 0);
      const lastSeen = new Date();
      try {
        await User.updateOne({ _id: userId }, { lastSeen });
      } catch (err) {
        console.error("failed to persist lastSeen", err);
      }
      // Someone hiding their presence never appeared online, so there is nothing to retract.
      if (
        !(await hiddenAmong([userId]).catch(() => new Set<string>())).has(
          userId,
        )
      ) {
        io.emit("presence:update", {
          userId,
          online: false,
          lastSeen: lastSeen.toISOString(),
        });
      }
    });
  });

  return io;
}
