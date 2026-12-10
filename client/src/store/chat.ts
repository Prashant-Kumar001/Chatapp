import { toast } from "sonner";
import { create } from "zustand";
import { api, errorMessage } from "@/lib/api";
import {
  conversationTitle,
  isIncomingRequest,
  messageSummary,
} from "@/lib/conversation";
import type {
  Conversation,
  ConversationPatch,
  ConversationStatus,
  ForwardResult,
  Message,
  MessagePage,
  PinPreview,
  StarItem,
  User,
} from "@/lib/types";
import { useAuthStore } from "./auth";
import { playPing, showDesktopNotification, useNotifyStore } from "./notify";

const PAGE_SIZE = 30;
const TYPING_TTL_MS = 5000;

export interface Thread {
  items: Message[]; // oldest -> newest, contiguous
  hasMore: boolean; // older messages exist
  /** Newer messages exist that aren't loaded (we jumped into the middle of history). */
  hasNewer: boolean;
  loading: boolean;
  loaded: boolean;
}

export type ConnectionState = "connecting" | "connected" | "disconnected";

/** Asks the open chat to scroll to a message and flash it. `nonce` makes repeat jumps re-trigger. */
export interface FocusTarget {
  conversationId: string;
  messageId: string;
  nonce: number;
}

interface SendPayload {
  content: string;
  replyTo?: string | null;
  attachmentId?: string | null;
}

interface ChatState {
  conversations: Conversation[];
  conversationsStatus: "idle" | "loading" | "ready" | "error";
  activeId: string | null;
  threads: Record<string, Thread>;
  typing: Record<string, string[]>; // conversationId -> userIds currently typing
  online: Record<string, boolean>;
  lastSeen: Record<string, string>;
  connection: ConnectionState;
  /** Composer context for the open conversation. */
  replyTo: Message | null;
  editing: Message | null;
  focus: FocusTarget | null;
  /** Ids of messages I starred (the list itself is fetched when the Starred dialog opens). */
  starred: Record<string, true>;

  loadConversations: () => Promise<void>;
  setActive: (id: string | null) => void;
  loadThread: (id: string, force?: boolean) => Promise<void>;
  loadOlder: (id: string) => Promise<void>;
  loadNewer: (id: string) => Promise<void>;
  jumpTo: (id: string, messageId: string) => Promise<void>;
  jumpToLatest: (id: string) => Promise<void>;
  /** `force` tells the server even when the local badge is 0 (a message just arrived in the open chat). */
  markRead: (id: string, force?: boolean) => void;
  sendMessage: (id: string, payload: SendPayload) => Promise<void>;
  editMessage: (
    id: string,
    messageId: string,
    content: string,
  ) => Promise<void>;
  deleteMessage: (id: string, messageId: string) => Promise<void>;
  toggleReaction: (
    id: string,
    messageId: string,
    emoji: string,
  ) => Promise<void>;
  /** Answer a request from someone with whom I have no chat yet (I have a private account). */
  answerRequest: (id: string, action: "accept" | "decline") => Promise<void>;
  pinMessage: (id: string, messageId: string) => Promise<void>;
  unpinMessage: (id: string, messageId: string) => Promise<void>;
  /** Block or unblock the other person in a 1:1 chat (or any user id). */
  setBlocked: (userId: string, blocked: boolean) => Promise<void>;
  /** Copy a message into up to 5 other chats. Each target succeeds or fails on its own. */
  forwardMessage: (
    id: string,
    messageId: string,
    conversationIds: string[],
  ) => Promise<ForwardResult[]>;
  toggleStar: (
    id: string,
    messageId: string,
    starred: boolean,
  ) => Promise<void>;
  loadStars: () => Promise<void>;
  fetchStarred: () => Promise<StarItem[]>;
  /** Pin/unpin/archive/unarchive a chat for me only. */
  setChatPref: (
    id: string,
    change: "pin" | "unpin" | "archive" | "unarchive",
  ) => Promise<void>;
  setReplyTo: (m: Message | null) => void;
  setEditing: (m: Message | null) => void;
  startDirect: (userId: string) => Promise<string>;
  createGroup: (name: string, participantIds: string[]) => Promise<string>;
  renameGroup: (id: string, name: string) => Promise<void>;
  /** Admin-only: description and/or "only admins can send" (and name). */
  updateGroup: (
    id: string,
    patch: { name?: string; description?: string; onlyAdminsMessage?: boolean },
  ) => Promise<void>;
  uploadGroupAvatar: (id: string, file: File) => Promise<void>;
  removeGroupAvatar: (id: string) => Promise<void>;
  addMembers: (id: string, userIds: string[]) => Promise<void>;
  /** Promote a member to admin, or demote an admin (owner) / step down (yourself). */
  setAdmin: (id: string, userId: string, admin: boolean) => Promise<void>;
  /** Admins: create/reset (`create`) or switch off (`revoke`) the group invite link. */
  setInvite: (id: string, action: "create" | "revoke") => Promise<void>;
  /** Join a group through an invite link; resolves to the conversation id. */
  joinByInvite: (code: string) => Promise<string>;
  /** Remove someone (admin) or leave (own id). */
  removeMember: (id: string, userId: string) => Promise<void>;
  resync: () => Promise<void>;
  reset: () => void;

  // socket event handlers
  setConnection: (state: ConnectionState) => void;
  onMessage: (m: Message) => void;
  onMessageUpdated: (m: Message) => void;
  onRead: (p: { conversationId: string; userId: string }) => void;
  onDeleted: (p: { conversationId: string; messageId: string }) => void;
  onTyping: (p: {
    conversationId: string;
    userId: string;
    isTyping: boolean;
  }) => void;
  onPresenceList: (ids: string[]) => void;
  onPresenceUpdate: (p: {
    userId: string;
    online: boolean;
    lastSeen?: string;
  }) => void;
  onConversationNew: (c: Conversation) => void;
  onConversationUpdated: (p: ConversationPatch) => void;
  onConversationRemoved: (p: { id: string }) => void;
  onConversationStatus: (p: {
    id: string;
    status: ConversationStatus;
    requester?: string;
  }) => void;
  onPins: (p: { id: string; pins: PinPreview[] }) => void;
  onBlockUpdate: (p: { userId: string; blocked: boolean }) => void;
  onUserUpdated: (user: User) => void;
  onStarUpdate: (p: { messageId: string; starred: boolean }) => void;
}

const me = () => useAuthStore.getState().user?.id ?? "";
const byRecent = (a: Conversation, b: Conversation) =>
  b.updatedAt.localeCompare(a.updatedAt);
const upsert = (list: Conversation[], conv: Conversation) =>
  [...list.filter((c) => c.id !== conv.id), conv].sort(byRecent);

const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
const clearTypingTimers = () => {
  typingTimers.forEach(clearTimeout);
  typingTimers.clear();
};

const initial = {
  conversations: [] as Conversation[],
  conversationsStatus: "idle" as const,
  activeId: null as string | null,
  threads: {} as Record<string, Thread>,
  typing: {} as Record<string, string[]>,
  online: {} as Record<string, boolean>,
  lastSeen: {} as Record<string, string>,
  connection: "connecting" as ConnectionState,
  replyTo: null as Message | null,
  editing: null as Message | null,
  focus: null as FocusTarget | null,
  starred: {} as Record<string, true>,
};

const emptyThread: Thread = {
  items: [],
  hasMore: false,
  hasNewer: false,
  loading: false,
  loaded: false,
};

/** Quoted snapshots inside other messages follow edits and deletions of the original. */
const refreshQuotes = (items: Message[], source: Message): Message[] =>
  items.map((x) =>
    x.replyTo?.id === source.id
      ? {
          ...x,
          replyTo: {
            ...x.replyTo,
            content: source.deleted ? "" : source.content.slice(0, 140),
            deleted: source.deleted,
            attachmentKind: source.deleted
              ? null
              : (source.attachment?.kind ?? null),
          },
        }
      : x,
  );

/**
 * Tells the person about a message they aren't looking at: an in-app toast while the tab is visible, a desktop
 * notification while it isn't, plus a chime. Muted chats and requests I already declined stay silent.
 */
function announce(conv: Conversation, msg: Message, isActive: boolean) {
  const myId = me();
  const notify = useNotifyStore.getState();
  if (notify.isMuted(conv.id)) return;
  if (conv.status === "declined" && conv.requester !== myId) return;

  const sender = conv.participants.find((p) => p.id === msg.sender);
  const name = msg.senderName ?? sender?.displayName ?? "New message";
  const isRequest = isIncomingRequest(conv, myId);
  const title = isRequest
    ? `Message request from ${name}`
    : conv.isGroup
      ? conversationTitle(conv, myId)
      : name;
  const mentionsMe = !!msg.mentions?.includes(myId);
  const body =
    conv.isGroup && !isRequest
      ? `${name.split(" ")[0]}${mentionsMe ? " mentioned you" : ""}: ${messageSummary(msg)}`
      : messageSummary(msg);

  if (notify.sound) playPing();
  if (document.visibilityState === "visible") {
    if (!isActive) toast(title, { description: body });
  } else if (notify.desktop) {
    showDesktopNotification(title, body, conv.id);
  }
}

export const useChatStore = create<ChatState>((set, get) => ({
  ...initial,

  loadConversations: async () => {
    if (get().conversationsStatus === "idle")
      set({ conversationsStatus: "loading" });
    try {
      const conversations = await api.get<Conversation[]>("/conversations");
      set({
        conversations: conversations.sort(byRecent),
        conversationsStatus: "ready",
      });
      void get().loadStars();
      const { activeId } = get();
      if (activeId) get().markRead(activeId);
    } catch (err) {
      if (get().conversationsStatus !== "ready")
        set({ conversationsStatus: "error" });
      throw err;
    }
  },

  setActive: (id) => {
    // A jump started from another chat (Starred messages) has already set its target: keep it.
    set((s) => ({
      activeId: id,
      replyTo: null,
      editing: null,
      focus: s.focus && s.focus.conversationId === id ? s.focus : null,
    }));
    if (!id) return;
    get()
      .loadThread(id)
      .catch((err) => toast.error(errorMessage(err)));
    get().markRead(id);
  },

  loadThread: async (id, force = false) => {
    const existing = get().threads[id];
    if (existing && (existing.loading || (existing.loaded && !force))) return;

    set((s) => ({
      threads: {
        ...s.threads,
        [id]: { ...(existing ?? emptyThread), loading: true },
      },
    }));

    try {
      const page = await api.get<MessagePage>(
        `/conversations/${id}/messages?limit=${PAGE_SIZE}`,
      );
      set((s) => {
        const current = s.threads[id]?.items ?? [];
        const newestFetched = page.messages.at(-1)?.id;
        // Keep anything that arrived over the socket while the request was in flight.
        const extra = current.filter(
          (m) =>
            !page.messages.some((p) => p.id === m.id) &&
            (newestFetched === undefined || m.id > newestFetched),
        );
        return {
          threads: {
            ...s.threads,
            [id]: {
              items: [...page.messages, ...extra],
              hasMore: page.hasMore,
              hasNewer: false,
              loading: false,
              loaded: true,
            },
          },
        };
      });
    } catch (err) {
      set((s) => {
        const t = s.threads[id];
        return t
          ? { threads: { ...s.threads, [id]: { ...t, loading: false } } }
          : s;
      });
      throw err;
    }
  },

  loadOlder: async (id) => {
    const t = get().threads[id];
    const oldest = t?.items[0];
    if (!t || t.loading || !t.hasMore || !oldest) return;

    set((s) => ({ threads: { ...s.threads, [id]: { ...t, loading: true } } }));
    try {
      const page = await api.get<MessagePage>(
        `/conversations/${id}/messages?limit=${PAGE_SIZE}&before=${oldest.id}`,
      );
      set((s) => {
        const cur = s.threads[id];
        if (!cur) return s;
        const known = new Set(cur.items.map((m) => m.id));
        const older = page.messages.filter((m) => !known.has(m.id));
        return {
          threads: {
            ...s.threads,
            [id]: {
              ...cur,
              items: [...older, ...cur.items],
              hasMore: page.hasMore,
              loading: false,
            },
          },
        };
      });
    } catch (err) {
      set((s) => {
        const cur = s.threads[id];
        return cur
          ? { threads: { ...s.threads, [id]: { ...cur, loading: false } } }
          : s;
      });
      throw err;
    }
  },

  loadNewer: async (id) => {
    const t = get().threads[id];
    const newest = t?.items.at(-1);
    if (!t || t.loading || !t.hasNewer || !newest) return;

    set((s) => ({ threads: { ...s.threads, [id]: { ...t, loading: true } } }));
    try {
      const page = await api.get<MessagePage>(
        `/conversations/${id}/messages?limit=${PAGE_SIZE}&after=${newest.id}`,
      );
      set((s) => {
        const cur = s.threads[id];
        if (!cur) return s;
        const known = new Set(cur.items.map((m) => m.id));
        const newer = page.messages.filter((m) => !known.has(m.id));
        return {
          threads: {
            ...s.threads,
            [id]: {
              ...cur,
              items: [...cur.items, ...newer],
              hasNewer: page.hasNewer,
              loading: false,
            },
          },
        };
      });
    } catch (err) {
      set((s) => {
        const cur = s.threads[id];
        return cur
          ? { threads: { ...s.threads, [id]: { ...cur, loading: false } } }
          : s;
      });
      throw err;
    }
  },

  jumpTo: async (id, messageId) => {
    const focus = () =>
      set({ focus: { conversationId: id, messageId, nonce: Date.now() } });
    if (get().threads[id]?.items.some((m) => m.id === messageId)) {
      focus();
      return;
    }
    // Not loaded: replace the thread with a window around the message.
    const page = await api.get<MessagePage>(
      `/conversations/${id}/messages?around=${messageId}&limit=${PAGE_SIZE}`,
    );
    set((s) => ({
      threads: {
        ...s.threads,
        [id]: {
          items: page.messages,
          hasMore: page.hasMore,
          hasNewer: page.hasNewer,
          loading: false,
          loaded: true,
        },
      },
      focus: { conversationId: id, messageId, nonce: Date.now() },
    }));
  },

  jumpToLatest: async (id) => {
    await get().loadThread(id, true);
    get().markRead(id);
  },

  markRead: (id, force = false) => {
    const conv = get().conversations.find((c) => c.id === id);
    if (!conv || (conv.unreadCount === 0 && !force)) return;
    // Opening a request must not send a "seen" receipt; that happens once it is accepted.
    if (isIncomingRequest(conv, me())) return;
    if (conv.unreadCount !== 0) {
      set((s) => ({
        conversations: s.conversations.map((c) =>
          c.id === id ? { ...c, unreadCount: 0, unreadMentions: 0 } : c,
        ),
      }));
    }
    api.post(`/conversations/${id}/read`).catch(() => {
      // Restore the badge so the next open retries.
      set((s) => ({
        conversations: s.conversations.map((c) =>
          c.id === id && c.unreadCount === 0
            ? {
                ...c,
                unreadCount: conv.unreadCount,
                unreadMentions: conv.unreadMentions,
              }
            : c,
        ),
      }));
    });
  },

  sendMessage: async (id, payload) => {
    const message = await api.post<Message>(
      `/conversations/${id}/messages`,
      payload,
    );
    get().onMessage(message); // de-duplicated against the socket echo
  },

  editMessage: async (id, messageId, content) => {
    const message = await api.patch<Message>(
      `/conversations/${id}/messages/${messageId}`,
      { content },
    );
    get().onMessageUpdated(message);
  },

  deleteMessage: async (id, messageId) => {
    await api.delete(`/conversations/${id}/messages/${messageId}`);
    get().onDeleted({ conversationId: id, messageId });
  },

  toggleReaction: async (id, messageId, emoji) => {
    const message = await api.post<Message>(
      `/conversations/${id}/messages/${messageId}/reactions`,
      { emoji },
    );
    get().onMessageUpdated(message);
  },

  answerRequest: async (id, action) => {
    const res = await api.post<{ status: ConversationStatus }>(
      `/conversations/${id}/${action}`,
    );
    get().onConversationStatus({
      id,
      status: res.status,
      requester: get().conversations.find((c) => c.id === id)?.requester,
    });
  },

  pinMessage: async (id, messageId) => {
    await api.post(`/conversations/${id}/messages/${messageId}/pin`);
  },

  unpinMessage: async (id, messageId) => {
    await api.delete(`/conversations/${id}/messages/${messageId}/pin`);
  },

  setBlocked: async (userId, blocked) => {
    if (blocked) await api.post(`/users/${userId}/block`);
    else await api.delete(`/users/${userId}/block`);
    get().onBlockUpdate({ userId, blocked });
  },

  forwardMessage: async (id, messageId, conversationIds) => {
    const { results } = await api.post<{ results: ForwardResult[] }>(
      `/conversations/${id}/messages/${messageId}/forward`,
      { conversationIds },
    );
    return results;
  },

  toggleStar: async (id, messageId, starred) => {
    // Optimistic: the star flips at once, and rolls back if the server says no.
    get().onStarUpdate({ messageId, starred });
    try {
      if (starred)
        await api.post(`/conversations/${id}/messages/${messageId}/star`);
      else await api.delete(`/conversations/${id}/messages/${messageId}/star`);
    } catch (err) {
      get().onStarUpdate({ messageId, starred: !starred });
      throw err;
    }
  },

  loadStars: async () => {
    try {
      const { items } = await api.get<{ items: StarItem[] }>("/stars");
      set({
        starred: Object.fromEntries(
          items.map((i) => [i.messageId, true as const]),
        ),
      });
    } catch {
      /* stars are a convenience; the dialog will retry */
    }
  },

  fetchStarred: async () => {
    const { items } = await api.get<{ items: StarItem[] }>("/stars");
    set({
      starred: Object.fromEntries(
        items.map((i) => [i.messageId, true as const]),
      ),
    });
    return items;
  },

  setChatPref: async (id, change) => {
    const path =
      change === "pin" || change === "unpin" ? "chat-pin" : "archive";
    const call =
      change === "pin" || change === "archive" ? api.post : api.delete;
    const { user } = await call<{ user: User }>(`/conversations/${id}/${path}`);
    useAuthStore.getState().setUser(user);
  },

  setReplyTo: (replyTo) => set({ replyTo, editing: null }),
  setEditing: (editing) => set({ editing, replyTo: null }),

  startDirect: async (userId) => {
    const conv = await api.post<Conversation>("/conversations", { userId });
    set((s) => ({ conversations: upsert(s.conversations, conv) }));
    return conv.id;
  },

  createGroup: async (name, participantIds) => {
    const conv = await api.post<Conversation>("/conversations", {
      name,
      participantIds,
    });
    set((s) => ({ conversations: upsert(s.conversations, conv) }));
    return conv.id;
  },

  renameGroup: async (id, name) => {
    const conv = await api.patch<Conversation>(`/conversations/${id}`, {
      name,
    });
    get().onConversationUpdated(conv);
  },

  updateGroup: async (id, patch) => {
    const conv = await api.patch<Conversation>(`/conversations/${id}`, patch);
    get().onConversationUpdated(conv);
  },

  setAdmin: async (id, userId, admin) => {
    const path = `/conversations/${id}/admins/${userId}`;
    get().onConversationUpdated(
      admin
        ? await api.post<Conversation>(path)
        : await api.delete<Conversation>(path),
    );
  },

  setInvite: async (id, action) => {
    const conv =
      action === "create"
        ? await api.post<Conversation>(`/conversations/${id}/invite`)
        : await api.delete<Conversation>(`/conversations/${id}/invite`);
    // The socket patch never carries the code, so keep it on the conversation ourselves.
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === id ? { ...c, inviteCode: conv.inviteCode ?? null } : c,
      ),
    }));
  },

  joinByInvite: async (code) => {
    const conv = await api.post<Conversation>(
      `/conversations/invite/${encodeURIComponent(code)}/join`,
    );
    set((s) => ({ conversations: upsert(s.conversations, conv) }));
    return conv.id;
  },

  uploadGroupAvatar: async (id, file) => {
    const form = new FormData();
    form.append("file", file);
    get().onConversationUpdated(
      await api.upload<Conversation>(`/conversations/${id}/avatar`, form),
    );
  },

  removeGroupAvatar: async (id) => {
    get().onConversationUpdated(
      await api.delete<Conversation>(`/conversations/${id}/avatar`),
    );
  },

  addMembers: async (id, userIds) => {
    const conv = await api.post<Conversation>(`/conversations/${id}/members`, {
      userIds,
    });
    get().onConversationUpdated(conv);
  },

  removeMember: async (id, userId) => {
    await api.delete(`/conversations/${id}/members/${userId}`);
    if (userId === me()) {
      get().onConversationRemoved({ id }); // leaving: drop it right away
    } else {
      set((s) => ({
        conversations: s.conversations.map((c) =>
          c.id === id
            ? {
                ...c,
                participants: c.participants.filter((p) => p.id !== userId),
              }
            : c,
        ),
      }));
    }
  },

  resync: async () => {
    const { activeId, threads } = get();
    try {
      await get().loadConversations();
      // Don't yank someone out of the history they jumped into.
      if (activeId && !threads[activeId]?.hasNewer)
        await get().loadThread(activeId, true);
    } catch {
      /* the next reconnect or user action will retry */
    }
  },

  reset: () => {
    clearTypingTimers();
    set({ ...initial });
  },

  /* ---------------------------- socket handlers ---------------------------- */

  setConnection: (connection) => set({ connection }),

  onMessage: (msg) => {
    const myId = me();
    const s = get();
    const conv = s.conversations.find((c) => c.id === msg.conversation);

    if (!conv) {
      // Someone started a chat with us: fetch it (its unread count already includes this message).
      api
        .get<Conversation>(`/conversations/${msg.conversation}`)
        .then((c) => {
          get().onConversationNew(c);
          if (msg.sender !== myId && !msg.system) announce(c, msg, false);
        })
        .catch(() => undefined);
      return;
    }

    const thread = s.threads[conv.id];
    const detached = thread?.hasNewer ?? false; // looking at old history: new messages are "unseen"
    const fromMe = msg.sender === myId;
    const isActive = s.activeId === conv.id;
    const viewing =
      isActive && document.visibilityState === "visible" && !detached;
    const alreadyKnown = thread?.items.some((m) => m.id === msg.id) ?? false;
    const isNew = !alreadyKnown && conv.lastMessage?.id !== msg.id;
    const counts = !fromMe && !msg.system; // system notices never become unread
    const mentionsMe = !!msg.mentions?.includes(myId);

    set((state) => {
      const t = state.threads[conv.id];
      return {
        conversations: state.conversations
          .map((c) =>
            c.id === conv.id
              ? {
                  ...c,
                  lastMessage: msg,
                  updatedAt: msg.createdAt,
                  unreadCount:
                    counts && !viewing && isNew
                      ? c.unreadCount + 1
                      : c.unreadCount,
                  unreadMentions:
                    counts && !viewing && isNew && mentionsMe
                      ? (c.unreadMentions ?? 0) + 1
                      : c.unreadMentions,
                }
              : c,
          )
          .sort(byRecent),
        threads:
          t && !t.hasNewer && !t.items.some((m) => m.id === msg.id)
            ? {
                ...state.threads,
                [conv.id]: { ...t, items: [...t.items, msg] },
              }
            : state.threads,
      };
    });

    // Stop showing "typing…" as soon as their message lands.
    get().onTyping({
      conversationId: conv.id,
      userId: msg.sender,
      isTyping: false,
    });

    if (counts && isNew) {
      if (viewing) {
        // The badge was never incremented for this message, so force the server call.
        get().markRead(conv.id, true);
        if (
          useNotifyStore.getState().sound &&
          !useNotifyStore.getState().isMuted(conv.id)
        )
          playPing();
      } else {
        announce(conv, msg, s.activeId === conv.id);
      }
    }
  },

  onMessageUpdated: (msg) =>
    set((s) => {
      const t = s.threads[msg.conversation];
      return {
        threads: t
          ? {
              ...s.threads,
              [msg.conversation]: {
                ...t,
                items: refreshQuotes(
                  t.items.map((m) => (m.id === msg.id ? msg : m)),
                  msg,
                ),
              },
            }
          : s.threads,
        conversations: s.conversations.map((c) =>
          c.id === msg.conversation && c.lastMessage?.id === msg.id
            ? { ...c, lastMessage: msg }
            : c,
        ),
        // Keep the composer's quote/edit target current too.
        replyTo: s.replyTo?.id === msg.id ? msg : s.replyTo,
      };
    }),

  onRead: ({ conversationId, userId }) =>
    set((s) => {
      const t = s.threads[conversationId];
      if (!t) return s;
      return {
        threads: {
          ...s.threads,
          [conversationId]: {
            ...t,
            items: t.items.map((m) =>
              m.sender !== userId && !m.readBy.includes(userId)
                ? { ...m, readBy: [...m.readBy, userId] }
                : m,
            ),
          },
        },
      };
    }),

  onDeleted: ({ conversationId, messageId }) =>
    set((s) => {
      const myId = me();
      const t = s.threads[conversationId];
      const conv = s.conversations.find((c) => c.id === conversationId);
      const target =
        t?.items.find((m) => m.id === messageId) ??
        (conv?.lastMessage?.id === messageId ? conv.lastMessage : undefined);
      const wasUnread =
        !!target &&
        !target.deleted &&
        target.sender !== myId &&
        !target.readBy.includes(myId);
      const wipe = (m: Message): Message =>
        m.id === messageId
          ? {
              ...m,
              deleted: true,
              content: "",
              reactions: [],
              attachment: null,
            }
          : m;

      return {
        threads: t
          ? {
              ...s.threads,
              [conversationId]: {
                ...t,
                items: refreshQuotes(t.items.map(wipe), {
                  ...(target ?? ({} as Message)),
                  id: messageId,
                  deleted: true,
                  content: "",
                  attachment: null,
                } as Message),
              },
            }
          : s.threads,
        conversations: s.conversations.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                lastMessage: c.lastMessage ? wipe(c.lastMessage) : null,
                unreadCount: wasUnread
                  ? Math.max(0, c.unreadCount - 1)
                  : c.unreadCount,
              }
            : c,
        ),
        editing: s.editing?.id === messageId ? null : s.editing,
        replyTo: s.replyTo?.id === messageId ? null : s.replyTo,
        starred: s.starred[messageId]
          ? (Object.fromEntries(
              Object.entries(s.starred).filter(([k]) => k !== messageId),
            ) as Record<string, true>)
          : s.starred,
      };
    }),

  onTyping: ({ conversationId, userId, isTyping }) => {
    const key = `${conversationId}:${userId}`;
    const existing = typingTimers.get(key);
    if (existing) clearTimeout(existing);
    typingTimers.delete(key);

    const remove = () =>
      set((s) => {
        const list = s.typing[conversationId];
        if (!list?.includes(userId)) return s;
        return {
          typing: {
            ...s.typing,
            [conversationId]: list.filter((id) => id !== userId),
          },
        };
      });

    if (!isTyping) return remove();

    set((s) => {
      const list = s.typing[conversationId] ?? [];
      return list.includes(userId)
        ? s
        : { typing: { ...s.typing, [conversationId]: [...list, userId] } };
    });
    // Safety net in case the "stopped typing" event is lost.
    typingTimers.set(key, setTimeout(remove, TYPING_TTL_MS));
  },

  onPresenceList: (ids) =>
    set({ online: Object.fromEntries(ids.map((id) => [id, true])) }),

  onPresenceUpdate: ({ userId, online, lastSeen }) =>
    set((s) => ({
      online: { ...s.online, [userId]: online },
      lastSeen: lastSeen
        ? { ...s.lastSeen, [userId]: lastSeen }
        : online
          ? s.lastSeen
          : // offline with no time = they hide it, so forget the one we had
            Object.fromEntries(
              Object.entries(s.lastSeen).filter(([id]) => id !== userId),
            ),
    })),

  onConversationNew: (conv) =>
    set((s) => ({ conversations: upsert(s.conversations, conv) })),

  onConversationUpdated: (patch) =>
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === patch.id
          ? {
              ...c,
              name: patch.name,
              admin: patch.admin,
              admins: patch.admins ?? [],
              description: patch.description ?? "",
              avatarUrl: patch.avatarUrl, // absent means the photo was removed
              onlyAdminsMessage: Boolean(patch.onlyAdminsMessage),
              participants: patch.participants,
            }
          : c,
      ),
    })),

  onConversationStatus: ({ id, status }) => {
    const conv = get().conversations.find((c) => c.id === id);
    if (!conv) return;
    if (conv.status === status) return; // our own REST response and the socket echo both land here
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === id
          ? {
              ...c,
              status,
              unreadCount:
                status === "declined" && c.requester !== me()
                  ? 0
                  : c.unreadCount,
            }
          : c,
      ),
    }));
    // I just accepted it and I'm looking at it: now the sender may see that it was read.
    if (status === "active" && conv.requester !== me() && get().activeId === id)
      get().markRead(id, true);
    if (status === "active" && conv.requester === me()) {
      const who =
        conv.participants.find((p) => p.id !== me())?.displayName ?? "They";
      toast.success(`${who} accepted your request`);
    }
  },

  // The server sends the whole list of pins whenever it changes, so there is nothing to merge.
  onPins: ({ id, pins }) =>
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === id ? { ...c, pins } : c,
      ),
    })),

  onBlockUpdate: ({ userId, blocked }) =>
    set((s) => ({
      conversations: s.conversations.map((c) =>
        !c.isGroup && c.participants.some((p) => p.id === userId)
          ? { ...c, blockedByMe: blocked }
          : c,
      ),
    })),

  // Someone changed their name, photo or bio (or deleted their account): refresh every place we hold a copy.
  onUserUpdated: (user) => {
    const myId = me();
    if (user.id === myId) {
      useAuthStore.getState().setUser(user);
      return;
    }
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.participants.some((p) => p.id === user.id)
          ? {
              ...c,
              participants: c.participants.map((p) =>
                p.id === user.id
                  ? {
                      ...p,
                      ...user,
                      avatarUrl: user.avatarUrl,
                      bio: user.bio,
                      status: user.status,
                      lastSeen: user.lastSeen,
                    }
                  : p,
              ),
            }
          : c,
      ),
    }));
  },

  onStarUpdate: ({ messageId, starred }) =>
    set((s) => {
      if (!!s.starred[messageId] === starred) return s;
      if (starred) return { starred: { ...s.starred, [messageId]: true } };
      const { [messageId]: _off, ...rest } = s.starred;
      return { starred: rest };
    }),

  onConversationRemoved: ({ id }) => {
    const conv = get().conversations.find((c) => c.id === id);
    if (!conv) return; // already handled locally (we left on purpose)
    set((s) => {
      const { [id]: _gone, ...threads } = s.threads;
      return {
        conversations: s.conversations.filter((c) => c.id !== id),
        threads,
      };
    });
    if (get().activeId === id || document.visibilityState === "visible") {
      toast(`You were removed from “${conv.name ?? "a group"}”`);
    }
  },
}));
