import {
  ArrowDown,
  ArrowLeft,
  Info,
  Loader2,
  Lock,
  Megaphone,
  MessageSquareText,
  Paperclip,
  Search,
} from "lucide-react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ChatSearch } from "@/components/ChatSearch";
import { BlockedBar } from "@/components/BlockedBar";
import { PinnedBar } from "@/components/PinnedBar";
import { Composer, type ComposerHandle } from "@/components/Composer";
import { IntroHint, RequestBar } from "@/components/RequestBar";
import { ForwardDialog } from "@/components/ForwardDialog";
import { ReportDialog } from "@/components/ReportDialog";
import { MessageBubble } from "@/components/MessageBubble";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { errorMessage } from "@/lib/api";
import { conversationTitle, isGroupAdmin, otherUser } from "@/lib/conversation";
import type { Conversation, Message } from "@/lib/types";
import { cn, formatDayLabel, formatLastSeen, sameDay } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";
import { useLightbox } from "@/store/lightbox";

const EMPTY: string[] = [];
const CLUSTER_GAP_MS = 5 * 60 * 1000;
const FRESH_MS = 4000;

interface Props {
  conversationId: string;
  infoOpen: boolean;
  onToggleInfo: () => void;
}

export function ChatWindow({ conversationId, infoOpen, onToggleInfo }: Props) {
  const navigate = useNavigate();
  const meId = useAuthStore((s) => s.user?.id ?? "");
  const conv = useChatStore((s) =>
    s.conversations.find((c) => c.id === conversationId),
  );
  const thread = useChatStore((s) => s.threads[conversationId]);
  const typingIds = useChatStore((s) => s.typing[conversationId]) ?? EMPTY;
  const focus = useChatStore((s) => s.focus);
  const loadOlder = useChatStore((s) => s.loadOlder);
  const loadNewer = useChatStore((s) => s.loadNewer);
  const jumpTo = useChatStore((s) => s.jumpTo);
  const jumpToLatest = useChatStore((s) => s.jumpToLatest);
  const deleteMessage = useChatStore((s) => s.deleteMessage);
  const toggleReaction = useChatStore((s) => s.toggleReaction);
  const pinMessage = useChatStore((s) => s.pinMessage);
  const unpinMessage = useChatStore((s) => s.unpinMessage);
  const toggleStar = useChatStore((s) => s.toggleStar);
  const starredIds = useChatStore((s) => s.starred);
  const setReplyTo = useChatStore((s) => s.setReplyTo);
  const setEditing = useChatStore((s) => s.setEditing);
  const openImage = useLightbox((s) => s.open);

  const otherId = conv && !conv.isGroup ? otherUser(conv, meId)?.id : undefined;
  const otherOnline = useChatStore((s) =>
    otherId ? !!s.online[otherId] : false,
  );

  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<ComposerHandle>(null);
  const stickToBottom = useRef(true);
  const heightBeforePrepend = useRef<number | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [nearBottom, setNearBottom] = useState(true);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [forwarding, setForwarding] = useState<Message | null>(null);
  const [reporting, setReporting] = useState<Message | null>(null);

  const hasConv = !!conv;
  const items = thread?.items;
  const firstId = items?.[0]?.id;
  const last = items?.at(-1);

  /* ---- scrolling ---- */

  // Keep the view pinned to the newest message unless the reader scrolled up.
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    if (stickToBottom.current || last?.sender === meId) {
      el.scrollTop = el.scrollHeight;
      stickToBottom.current = true;
    }
    // `hasConv`: on a deep link the messages can arrive before the conversation list, so the
    // scroll area only mounts later and this effect must run again once it exists.
  }, [last?.id, thread?.loaded, typingIds.length, meId, last?.sender, hasConv]);

  // Images and fonts finish loading after the first paint and make the list taller; keep pinned.
  useLayoutEffect(() => {
    const content = contentRef.current;
    const viewport = viewportRef.current;
    if (!content || !viewport || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (stickToBottom.current && heightBeforePrepend.current === null)
        viewport.scrollTop = viewport.scrollHeight;
    });
    ro.observe(content);
    return () => ro.disconnect();
  }, [hasConv]);

  // After older messages are prepended, restore the scroll offset so the view doesn't jump.
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (el && heightBeforePrepend.current !== null) {
      el.scrollTop += el.scrollHeight - heightBeforePrepend.current;
      heightBeforePrepend.current = null;
    }
  }, [firstId]);

  // Jump to a message (search result, quoted reply) and flash it.
  useLayoutEffect(() => {
    if (!focus || focus.conversationId !== conversationId) return;
    const el = document.getElementById(`msg-${focus.messageId}`);
    if (!el) return;
    stickToBottom.current = false;
    el.scrollIntoView({ block: "center" });
    setHighlightId(focus.messageId);
    const t = setTimeout(() => setHighlightId(null), 1800);
    return () => clearTimeout(t);
  }, [focus, conversationId]);

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottom.current = distance < 80;
    setNearBottom(distance < 160);

    if (el.scrollTop < 120 && thread?.hasMore && !thread.loading) {
      heightBeforePrepend.current = el.scrollHeight;
      loadOlder(conversationId).catch((err) => {
        heightBeforePrepend.current = null;
        toast.error(errorMessage(err));
      });
    }
    if (distance < 240 && thread?.hasNewer && !thread.loading) {
      loadNewer(conversationId).catch((err) => toast.error(errorMessage(err)));
    }
  };

  const scrollToLatest = () => {
    if (thread?.hasNewer) {
      stickToBottom.current = true;
      jumpToLatest(conversationId).catch((err) =>
        toast.error(errorMessage(err)),
      );
      return;
    }
    const el = viewportRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  /* ---- message actions (stable identities so memoised bubbles skip re-rendering) ---- */

  const names = useMemo(() => {
    const m = new Map<string, string>();
    items?.forEach((x) => x.senderName && m.set(x.sender, x.senderName));
    conv?.participants.forEach((p) => m.set(p.id, p.displayName));
    return m;
  }, [items, conv?.participants]);
  const namesRef = useRef(names);
  namesRef.current = names;
  const nameOf = useCallback(
    (id: string) => namesRef.current.get(id) ?? "Former member",
    [],
  );

  const onReply = useCallback((m: Message) => setReplyTo(m), [setReplyTo]);
  const onEdit = useCallback((m: Message) => setEditing(m), [setEditing]);
  const onDelete = useCallback(
    (m: Message) => {
      deleteMessage(conversationId, m.id).catch((err) =>
        toast.error(errorMessage(err)),
      );
    },
    [deleteMessage, conversationId],
  );
  const onReact = useCallback(
    (m: Message, emoji: string) => {
      toggleReaction(conversationId, m.id, emoji).catch((err) =>
        toast.error(errorMessage(err)),
      );
    },
    [toggleReaction, conversationId],
  );
  const onPin = useCallback(
    (m: Message, pinned: boolean) => {
      (pinned
        ? unpinMessage(conversationId, m.id)
        : pinMessage(conversationId, m.id)
      )
        .then(() =>
          toast.success(pinned ? "Message unpinned" : "Message pinned"),
        )
        .catch((err) => toast.error(errorMessage(err)));
    },
    [pinMessage, unpinMessage, conversationId],
  );
  const onStar = useCallback(
    (m: Message, starred: boolean) => {
      toggleStar(conversationId, m.id, !starred)
        .then(() =>
          toast.success(starred ? "Removed from starred" : "Message starred"),
        )
        .catch((err) => toast.error(errorMessage(err)));
    },
    [toggleStar, conversationId],
  );
  const onForward = useCallback((m: Message) => setForwarding(m), []);
  const onReport = useCallback((m: Message) => setReporting(m), []);
  const usernameOf = useCallback(
    (id: string) =>
      useChatStore
        .getState()
        .conversations.find((c) => c.id === conversationId)
        ?.participants.find((p) => p.id === id)?.username,
    [conversationId],
  );
  const onJump = useCallback(
    (messageId: string) => {
      jumpTo(conversationId, messageId).catch((err) =>
        toast.error(errorMessage(err)),
      );
    },
    [jumpTo, conversationId],
  );

  const avatars = useMemo(() => {
    const m = new Map<string, string>();
    conv?.participants.forEach((p) => p.avatarUrl && m.set(p.id, p.avatarUrl));
    return m;
  }, [conv?.participants]);
  const pinnedIds = useMemo(
    () => new Set(conv?.pins.map((p) => p.messageId)),
    [conv?.pins],
  );

  const rows = useMemo(
    () => (conv && items ? buildRows(items, conv, meId) : []),
    [items, conv, meId],
  );

  if (!conv) return null;

  // While a request is pending, the sender gets exactly one intro message.
  const sentIntro =
    conv.status === "pending" &&
    conv.requester === meId &&
    (conv.lastMessage?.sender === meId ||
      (items ?? []).some((m) => m.sender === meId && !m.system));

  const title = conversationTitle(conv, meId);
  const otherPrivate = !conv.isGroup && !!otherUser(conv, meId)?.isPrivate;
  const typingNames = typingIds
    .map(
      (id) =>
        conv.participants.find((p) => p.id === id)?.displayName.split(" ")[0],
    )
    .filter((n): n is string => !!n);
  const showJump = !nearBottom || !!thread?.hasNewer;

  const hasFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer.types).includes("Files");

  return (
    <div
      className="relative flex h-full min-h-0 flex-col"
      onDragEnter={(e) => {
        if (hasFiles(e)) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDragging(false);
        composerRef.current?.addFiles([...e.dataTransfer.files]);
      }}
    >
      <header className="flex items-center gap-2 border-b bg-card/90 px-3 py-2.5 backdrop-blur">
        <Button
          size="icon"
          variant="ghost"
          className="md:hidden"
          onClick={() => navigate("/")}
          aria-label="Back to conversations"
        >
          <ArrowLeft />
        </Button>
        <button
          type="button"
          onClick={onToggleInfo}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Conversation details"
        >
          <UserAvatar
            id={otherId ?? conv.id}
            name={title}
            group={conv.isGroup}
            online={otherOnline}
            src={
              conv.isGroup ? conv.avatarUrl : otherUser(conv, meId)?.avatarUrl
            }
            className="h-10 w-10"
          />
          <div className="min-w-0">
            <h2 className="flex items-center gap-1 truncate text-sm font-semibold">
              <span className="truncate">{title}</span>
              {!conv.isGroup && otherPrivate && (
                <Lock
                  className="h-3 w-3 shrink-0 text-muted-foreground"
                  aria-label="Private account"
                />
              )}
            </h2>
            <HeaderStatus conv={conv} meId={meId} typingNames={typingNames} />
          </div>
        </button>
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "shrink-0",
            searchOpen && "bg-accent text-accent-foreground",
          )}
          onClick={() => setSearchOpen((o) => !o)}
          aria-label="Search in conversation"
          aria-pressed={searchOpen}
          title="Search"
        >
          <Search />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "shrink-0",
            infoOpen && "bg-accent text-accent-foreground",
          )}
          onClick={onToggleInfo}
          aria-label="Toggle details panel"
          aria-pressed={infoOpen}
          title="Details"
        >
          <Info />
        </Button>
      </header>

      <PinnedBar
        pins={conv.pins}
        onJump={onJump}
        onUnpin={(id) => onPin({ id } as Message, true)}
      />

      {searchOpen && (
        <ChatSearch
          conversationId={conversationId}
          nameOf={nameOf}
          meId={meId}
          onClose={() => setSearchOpen(false)}
          onPick={(id) => {
            setSearchOpen(false);
            onJump(id);
          }}
        />
      )}

      <div className="relative min-h-0 flex-1">
        <ScrollArea
          className="chat-bg h-full"
          viewportRef={viewportRef}
          onViewportScroll={onScroll}
        >
          <div
            ref={contentRef}
            className="mx-auto flex min-h-full max-w-3xl flex-col px-3 py-4 sm:px-6"
          >
            {thread?.loading && thread.items.length > 0 && (
              <div
                className="flex justify-center py-2 text-muted-foreground"
                role="status"
              >
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="sr-only">Loading messages</span>
              </div>
            )}
            {thread && !thread.hasMore && thread.items.length > 0 && (
              <p className="py-2 text-center text-xs text-muted-foreground">
                Beginning of the conversation
              </p>
            )}

            {!thread || (!thread.loaded && thread.items.length === 0) ? (
              <div
                className="flex flex-1 items-center justify-center text-muted-foreground"
                role="status"
              >
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="sr-only">Loading messages</span>
              </div>
            ) : thread.items.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                <MessageSquareText className="h-8 w-8" />
                <p className="text-sm">
                  No messages yet. Say hello to {title}!
                </p>
              </div>
            ) : (
              rows.map((row) =>
                row.type === "day" ? (
                  <div key={row.key} className="my-3 flex justify-center">
                    <span className="rounded-full bg-background/90 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm ring-1 ring-border backdrop-blur">
                      {row.label}
                    </span>
                  </div>
                ) : (
                  <MessageBubble
                    key={row.message.id}
                    message={row.message}
                    mine={row.mine}
                    isGroup={conv.isGroup}
                    meId={meId}
                    readByAll={row.readByAll}
                    startsCluster={row.startsCluster}
                    endsCluster={row.endsCluster}
                    fresh={row.fresh}
                    highlighted={highlightId === row.message.id}
                    pinned={pinnedIds.has(row.message.id)}
                    avatarUrl={avatars.get(row.message.sender)}
                    starred={!!starredIds[row.message.id]}
                    nameOf={nameOf}
                    usernameOf={usernameOf}
                    onReply={onReply}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onReact={onReact}
                    onJump={onJump}
                    onPin={onPin}
                    onStar={onStar}
                    onForward={onForward}
                    onReport={onReport}
                    onOpenImage={openImage}
                  />
                ),
              )
            )}

            {typingNames.length > 0 && <TypingIndicator names={typingNames} />}
          </div>
        </ScrollArea>

        {showJump && (
          <Button
            size="icon"
            variant="secondary"
            onClick={scrollToLatest}
            className="absolute bottom-4 right-5 z-20 h-10 w-10 rounded-full border shadow-lg animate-in fade-in zoom-in-95"
            aria-label={
              conv.unreadCount > 0
                ? `Jump to latest, ${conv.unreadCount} new`
                : "Jump to latest"
            }
          >
            <ArrowDown />
            {conv.unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground">
                {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
              </span>
            )}
          </Button>
        )}
      </div>

      {conv.isGroup && conv.onlyAdminsMessage && !isGroupAdmin(conv, meId) ? (
        <div className="flex items-center justify-center gap-2 border-t bg-card px-4 py-4 text-sm text-muted-foreground">
          <Megaphone className="h-4 w-4 shrink-0" /> Only group admins can send
          messages here.
        </div>
      ) : !conv.isGroup &&
        (conv.blockedByMe || otherUser(conv, meId)?.deleted) ? (
        <BlockedBar
          other={otherUser(conv, meId)}
          deleted={!!otherUser(conv, meId)?.deleted}
        />
      ) : conv.status === "declined" ||
        (conv.status === "pending" &&
          (conv.requester !== meId || sentIntro)) ? (
        <RequestBar conv={conv} meId={meId} />
      ) : (
        <>
          {conv.status === "pending" && <IntroHint name={title} />}
          <Composer
            key={conversationId}
            ref={composerRef}
            conversationId={conversationId}
            intro={conv.status === "pending"}
          />
        </>
      )}

      {reporting && (
        <ReportDialog
          open
          onOpenChange={(o) => !o && setReporting(null)}
          userId={reporting.sender}
          userName={nameOf(reporting.sender)}
          messageId={reporting.id}
        />
      )}
      <ForwardDialog
        message={forwarding}
        fromId={conversationId}
        onClose={() => setForwarding(null)}
      />

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary px-12 py-10 text-primary">
            <Paperclip className="h-8 w-8" />
            <p className="text-sm font-semibold">Drop files to attach</p>
            <p className="text-xs text-muted-foreground">
              Up to 5 files, 10 MB each
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function HeaderStatus({
  conv,
  meId,
  typingNames,
}: {
  conv: Conversation;
  meId: string;
  typingNames: string[];
}) {
  const other = conv.isGroup ? undefined : otherUser(conv, meId);
  const online = useChatStore((s) => (other ? !!s.online[other.id] : false));
  const lastSeen =
    useChatStore((s) => (other ? s.lastSeen[other.id] : undefined)) ??
    other?.lastSeen;

  let text: string;
  let highlight = false;
  if (typingNames.length > 0) {
    text = conv.isGroup ? `${typingNames.join(", ")} typing…` : "typing…";
    highlight = true;
  } else if (conv.isGroup) {
    text = conv.participants
      .map((p) => (p.id === meId ? "You" : p.displayName))
      .join(", ");
  } else if (online) {
    text = "online";
    highlight = true;
  } else {
    text = formatLastSeen(lastSeen);
  }

  return (
    <p
      className={
        highlight
          ? "truncate text-xs font-medium text-primary"
          : "truncate text-xs text-muted-foreground"
      }
    >
      {text}
    </p>
  );
}

function TypingIndicator({ names }: { names: string[] }) {
  return (
    <div
      className="mt-3 flex items-center gap-2"
      role="status"
      aria-label={`${names.join(", ")} typing`}
    >
      <div className="flex items-center gap-1 rounded-2xl border bg-card px-3 py-3 shadow-sm">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="typing-dot h-1.5 w-1.5 rounded-full bg-muted-foreground"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
    </div>
  );
}

type Row =
  | { type: "day"; key: string; label: string }
  | {
      type: "message";
      message: Message;
      mine: boolean;
      readByAll: boolean;
      startsCluster: boolean;
      endsCluster: boolean;
      fresh: boolean;
    };

/** Two neighbours belong to one visual run if same sender, same day and close in time. */
const sameRun = (a: Message | undefined, b: Message | undefined) =>
  !!a &&
  !!b &&
  !a.system &&
  !b.system &&
  a.sender === b.sender &&
  sameDay(a.createdAt, b.createdAt) &&
  Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) <=
    CLUSTER_GAP_MS;

function buildRows(items: Message[], conv: Conversation, meId: string): Row[] {
  const rows: Row[] = [];
  const now = Date.now();

  items.forEach((message, i) => {
    const prev = items[i - 1];
    const next = items[i + 1];
    if (!prev || !sameDay(prev.createdAt, message.createdAt)) {
      rows.push({
        type: "day",
        key: `day-${message.id}`,
        label: formatDayLabel(message.createdAt),
      });
    }

    rows.push({
      type: "message",
      message,
      mine: message.sender === meId,
      startsCluster: !sameRun(prev, message),
      endsCluster: !sameRun(message, next),
      fresh: now - new Date(message.createdAt).getTime() < FRESH_MS,
      readByAll: conv.participants.every((p) => message.readBy.includes(p.id)),
    });
  });
  return rows;
}
