import {
  Archive,
  ArrowLeft,
  ChevronRight,
  Inbox,
  MessageCircle,
  MessageSquareText,
  Plus,
  Search,
  SquarePen,
  WifiOff,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AccountMenu } from "@/components/AccountMenu";
import { SearchDialog } from "@/components/SearchDialog";
import { ConversationItem } from "@/components/ConversationItem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { errorMessage } from "@/lib/api";
import { conversationTitle, isIncomingRequest } from "@/lib/conversation";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";

type Filter = "all" | "unread" | "groups" | "requests" | "archived";

export function Sidebar({
  activeId,
  onNewChat,
}: {
  activeId: string | null;
  onNewChat: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const conversations = useChatStore((s) => s.conversations);
  const status = useChatStore((s) => s.conversationsStatus);
  const connection = useChatStore((s) => s.connection);
  const loadConversations = useChatStore((s) => s.loadConversations);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const meId = user?.id ?? "";
  const archivedSet = useMemo(
    () => new Set(user?.archivedChats ?? []),
    [user?.archivedChats],
  );
  const pinnedOrder = user?.pinnedChats;
  // Requests from strangers (I have a private account) live in their own tab until I accept them.
  const requests = useMemo(
    () => conversations.filter((c) => isIncomingRequest(c, meId)),
    [conversations, meId],
  );
  const allChats = useMemo(
    () => conversations.filter((c) => !isIncomingRequest(c, meId)),
    [conversations, meId],
  );
  const archivedChats = useMemo(
    () => allChats.filter((c) => archivedSet.has(c.id)),
    [allChats, archivedSet],
  );
  // Pinned chats stay on top (in the order they were pinned); the rest keep their recency order.
  const chats = useMemo(() => {
    const live = allChats.filter((c) => !archivedSet.has(c.id));
    const rank = (id: string) => pinnedOrder?.indexOf(id) ?? -1;
    return [
      ...live
        .filter((c) => rank(c.id) >= 0)
        .sort((a, b) => rank(a.id) - rank(b.id)),
      ...live.filter((c) => rank(c.id) < 0),
    ];
  }, [allChats, archivedSet, pinnedOrder]);
  const pendingRequests = requests.filter((c) => c.status === "pending");
  const unreadChats = chats.filter((c) => c.unreadCount > 0).length;
  const groupChats = chats.filter((c) => c.isGroup).length;
  const archivedUnread = archivedChats.reduce(
    (n, c) => n + (c.unreadCount > 0 ? 1 : 0),
    0,
  );
  const activeFilter: Filter =
    filter === "requests" && requests.length === 0
      ? "all"
      : filter === "archived" && archivedChats.length === 0
        ? "all"
        : filter;

  // Once the last request is answered (or the last chat unarchived), leave that view so the list doesn't go empty.
  useEffect(() => {
    if (filter === "requests" && requests.length === 0) setFilter("all");
    if (filter === "archived" && archivedChats.length === 0) setFilter("all");
  }, [filter, requests.length, archivedChats.length]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Typing a search looks through archived chats too.
    const pool =
      activeFilter === "requests"
        ? requests
        : activeFilter === "archived"
          ? archivedChats
          : q && activeFilter === "all"
            ? [...chats, ...archivedChats]
            : chats;
    return pool.filter((c) => {
      if (activeFilter === "unread" && c.unreadCount === 0) return false;
      if (activeFilter === "groups" && !c.isGroup) return false;
      return !q || conversationTitle(c, meId).toLowerCase().includes(q);
    });
  }, [chats, requests, archivedChats, query, activeFilter, meId]);

  if (!user) return null;

  const showRequestsRow =
    activeFilter === "all" && !query && pendingRequests.length > 0;
  const showArchivedRow =
    activeFilter === "all" && !query && archivedChats.length > 0;
  const inArchive = activeFilter === "archived";

  const chips: { id: Filter; label: string; count?: number }[] = [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread", count: unreadChats },
    { id: "groups", label: "Groups", count: groupChats },
    ...(requests.length > 0
      ? [
          {
            id: "requests" as const,
            label: "Requests",
            count: pendingRequests.length,
          },
        ]
      : []),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-4">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white md:hidden">
            <MessageCircle className="h-5 w-5" />
          </span>
          <h1 className="text-xl font-semibold tracking-tight">
            <span className="md:hidden">Chatter</span>
            <span className="hidden md:inline">Chats</span>
          </h1>
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setSearchOpen(true)}
            aria-label="Search messages"
            title="Search messages (Ctrl+K)"
            className="rounded-full"
          >
            <MessageSquareText />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={onNewChat}
            aria-label="New chat"
            className="rounded-full"
          >
            <SquarePen />
          </Button>
          <span className="md:hidden">
            <AccountMenu />
          </span>
        </div>
      </div>

      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} />

      {connection !== "connected" && (
        <div
          role="status"
          className="mx-4 mb-2 flex items-center gap-2 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300"
        >
          <WifiOff className="h-3.5 w-3.5" />
          {connection === "connecting"
            ? "Connecting…"
            : "Offline — reconnecting…"}
        </div>
      )}

      <div className="relative px-4">
        <Search className="pointer-events-none absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search conversations"
          aria-label="Search conversations"
          className="h-10 rounded-full border-transparent bg-secondary pl-9 focus-visible:bg-background"
        />
      </div>

      {inArchive ? (
        <div className="flex items-center gap-2 px-4 pb-2 pt-3">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 rounded-full"
            onClick={() => setFilter("all")}
            aria-label="Back to chats"
          >
            <ArrowLeft />
          </Button>
          <h2 className="text-sm font-semibold">Archived chats</h2>
        </div>
      ) : (
        <div
          className="flex gap-1.5 px-4 pb-2 pt-3"
          role="tablist"
          aria-label="Filter conversations"
        >
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === chip.id}
              onClick={() => setFilter(chip.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                activeFilter === chip.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-secondary text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              {chip.label}
              {!!chip.count && chip.count > 0 && (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[10px] font-semibold",
                    activeFilter === chip.id ? "bg-white/25" : "bg-background",
                  )}
                >
                  {chip.count}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      <ScrollArea className="min-h-0 flex-1">
        <nav className="space-y-0.5 px-2 pb-4" aria-label="Conversations">
          {status === "loading" || status === "idle" ? (
            <SidebarSkeleton />
          ) : status === "error" && conversations.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              <p>Couldn't load your conversations.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() =>
                  loadConversations().catch((e) => toast.error(errorMessage(e)))
                }
              >
                Try again
              </Button>
            </div>
          ) : visible.length === 0 && !showRequestsRow && !showArchivedRow ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              {conversations.length === 0 ? (
                <>
                  <p className="font-medium text-foreground">
                    No conversations yet
                  </p>
                  <p className="mt-1">Start one to see it here.</p>
                  <Button size="sm" className="mt-4" onClick={onNewChat}>
                    <Plus /> New chat
                  </Button>
                </>
              ) : activeFilter === "unread" && !query ? (
                "You're all caught up 🎉"
              ) : (
                "No conversations match."
              )}
            </div>
          ) : (
            <>
              {showRequestsRow && (
                <button
                  type="button"
                  onClick={() => setFilter("requests")}
                  className="mb-1 flex w-full items-center gap-3 rounded-xl bg-accent/60 px-3 py-2.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-primary">
                    <Inbox className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      Message requests
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {pendingRequests.length}{" "}
                      {pendingRequests.length === 1
                        ? "person wants"
                        : "people want"}{" "}
                      to chat with you
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              )}
              {showArchivedRow && (
                <button
                  type="button"
                  onClick={() => setFilter("archived")}
                  className="mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                    <Archive className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">Archived</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {archivedChats.length}{" "}
                      {archivedChats.length === 1 ? "chat" : "chats"}
                    </span>
                  </span>
                  {archivedUnread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                      {archivedUnread}
                    </span>
                  )}
                </button>
              )}
              {(activeFilter === "requests"
                ? visible.filter((c) => c.status === "pending")
                : visible
              ).map((c) => (
                <ConversationItem
                  key={c.id}
                  conversation={c}
                  meId={meId}
                  active={c.id === activeId}
                />
              ))}
              {activeFilter === "requests" &&
                visible.some((c) => c.status === "declined") && (
                  <>
                    <p className="px-3 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Declined
                    </p>
                    {visible
                      .filter((c) => c.status === "declined")
                      .map((c) => (
                        <ConversationItem
                          key={c.id}
                          conversation={c}
                          meId={meId}
                          active={c.id === activeId}
                        />
                      ))}
                  </>
                )}
            </>
          )}
        </nav>
      </ScrollArea>
    </div>
  );
}

function SidebarSkeleton() {
  return (
    <div className="space-y-1 px-1" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className="flex animate-pulse items-center gap-3 px-2 py-2.5"
        >
          <div className="h-12 w-12 rounded-full bg-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/2 rounded bg-muted" />
            <div className="h-3 w-3/4 rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
