import { io, type Socket } from "socket.io-client";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";
import type {
  Conversation,
  ConversationPatch,
  ConversationStatus,
  Message,
  PinPreview,
  User,
} from "./types";
import { SERVER_URL } from "./env";

let socket: Socket | null = null;
let hasConnectedBefore = false;

export function connectSocket(token: string) {
  if (socket) return;

  const chat = () => useChatStore.getState();
  const s = io(SERVER_URL || undefined, { auth: { token } });
  socket = s;

  s.on("connect", () => {
    chat().setConnection("connected");
    // After a drop we may have missed events, so refetch rather than trust local state.
    if (hasConnectedBefore) void chat().resync();
    hasConnectedBefore = true;
  });
  s.on("disconnect", () => chat().setConnection("disconnected"));
  s.io.on("reconnect_attempt", () => chat().setConnection("connecting"));
  s.on("connect_error", (err) => {
    if (err.message === "Unauthorized") useAuthStore.getState().logout();
    else chat().setConnection("disconnected");
  });

  s.on("message:new", (m: Message) => chat().onMessage(m));
  s.on("message:updated", (m: Message) => chat().onMessageUpdated(m));
  s.on("messages:read", (p: { conversationId: string; userId: string }) =>
    chat().onRead(p),
  );
  s.on("message:deleted", (p: { conversationId: string; messageId: string }) =>
    chat().onDeleted(p),
  );
  s.on(
    "typing",
    (p: { conversationId: string; userId: string; isTyping: boolean }) =>
      chat().onTyping(p),
  );
  s.on("presence:list", (ids: string[]) => chat().onPresenceList(ids));
  s.on(
    "presence:update",
    (p: { userId: string; online: boolean; lastSeen?: string }) =>
      chat().onPresenceUpdate(p),
  );
  s.on("conversation:new", (c: Conversation) => chat().onConversationNew(c));
  s.on("conversation:updated", (p: ConversationPatch) =>
    chat().onConversationUpdated(p),
  );
  s.on("conversation:removed", (p: { id: string }) =>
    chat().onConversationRemoved(p),
  );
  s.on(
    "conversation:status",
    (p: { id: string; status: ConversationStatus; requester?: string }) =>
      chat().onConversationStatus(p),
  );
  s.on("conversation:pins", (p: { id: string; pins: PinPreview[] }) =>
    chat().onPins(p),
  );
  s.on("block:update", (p: { userId: string; blocked: boolean }) =>
    chat().onBlockUpdate(p),
  );
  s.on("stars:update", (p: { messageId: string; starred: boolean }) =>
    chat().onStarUpdate(p),
  );
  s.on("user:updated", (u: User) => chat().onUserUpdated(u));
}

export function disconnectSocket() {
  socket?.removeAllListeners();
  socket?.io.removeAllListeners();
  socket?.disconnect();
  socket = null;
  hasConnectedBefore = false;
}

export function emitTyping(conversationId: string, isTyping: boolean) {
  if (socket?.connected) socket.emit("typing", { conversationId, isTyping });
}
