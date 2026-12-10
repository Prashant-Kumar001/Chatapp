import { MessageCircle, SquarePen } from "lucide-react";
import { useEffect, useState } from "react";
import { Outlet, useMatch, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ChatWindow } from "@/components/ChatWindow";
import { InfoPanel } from "@/components/InfoPanel";
import { Lightbox } from "@/components/Lightbox";
import { NewChatDialog } from "@/components/NewChatDialog";
import { Rail } from "@/components/Rail";
import { Sidebar } from "@/components/Sidebar";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { errorMessage } from "@/lib/api";
import { syncPushSubscription } from "@/lib/push";
import { connectSocket, disconnectSocket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";
import { OPEN_CHAT_EVENT } from "@/store/notify";

/** Layout route: owns the socket + chat state lifecycle, and renders rail, list, chat and details. */
export function ChatPage() {
  const navigate = useNavigate();
  const token = useAuthStore((s) => s.token);
  const activeId = useMatch("/c/:id")?.params.id ?? null;
  const wide = useMediaQuery("(min-width: 1280px)");

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const setActive = useChatStore((s) => s.setActive);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const markRead = useChatStore((s) => s.markRead);
  const status = useChatStore((s) => s.conversationsStatus);
  const activeExists = useChatStore((s) =>
    activeId ? s.conversations.some((c) => c.id === activeId) : true,
  );
  const totalUnread = useChatStore((s) =>
    s.conversations.reduce((n, c) => n + c.unreadCount, 0),
  );

  // Connect once per session; tear everything down on sign-out.
  useEffect(() => {
    if (!token) return;
    connectSocket(token);
    loadConversations().catch((err) => toast.error(errorMessage(err)));
    return () => {
      disconnectSocket();
      useChatStore.getState().reset();
    };
  }, [token, loadConversations]);

  // The URL is the source of truth for which conversation is open.
  useEffect(() => {
    setActive(activeId);
  }, [activeId, setActive]);

  // On screens where details open as a drawer, don't carry it over to the next conversation.
  useEffect(() => {
    if (!wide) setInfoOpen(false);
  }, [activeId, wide]);

  // Unknown or no-longer-accessible conversation id in the URL (e.g. removed from a group).
  useEffect(() => {
    if (status === "ready" && activeId && !activeExists)
      navigate("/", { replace: true });
  }, [status, activeId, activeExists, navigate]);

  // Keep this device's push subscription registered with the server (no-op unless the user turned it on).
  useEffect(() => {
    void syncPushSubscription();
  }, []);

  // Clicking a desktop notification brings the window forward and opens that chat.
  useEffect(() => {
    const open = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (typeof id === "string") navigate(`/c/${id}`);
    };
    window.addEventListener(OPEN_CHAT_EVENT, open);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, open);
  }, [navigate]);

  // Messages that arrived while the tab was hidden count as read once the user comes back.
  useEffect(() => {
    const onVisible = () => {
      const id = useChatStore.getState().activeId;
      if (id && document.visibilityState === "visible") markRead(id);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [markRead]);

  useEffect(() => {
    document.title =
      totalUnread > 0
        ? `(${totalUnread > 99 ? "99+" : totalUnread}) Chatter`
        : "Chatter";
    return () => {
      document.title = "Chatter";
    };
  }, [totalUnread]);

  const showInfo = infoOpen && !!activeId && activeExists;
  const closeInfo = () => setInfoOpen(false);

  return (
    <div className="flex h-[100dvh] overflow-hidden pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      <Rail onNewChat={() => setNewChatOpen(true)} />

      <aside
        className={cn(
          "w-full flex-col border-r md:flex md:w-[340px] md:shrink-0",
          activeId ? "hidden" : "flex",
        )}
      >
        <Sidebar activeId={activeId} onNewChat={() => setNewChatOpen(true)} />
      </aside>

      <main
        className={cn(
          "min-w-0 flex-1 flex-col md:flex",
          activeId ? "flex" : "hidden",
        )}
      >
        {activeId ? (
          <ChatWindow
            key={activeId}
            conversationId={activeId}
            infoOpen={showInfo}
            onToggleInfo={() => setInfoOpen((o) => !o)}
          />
        ) : (
          <EmptyState onNewChat={() => setNewChatOpen(true)} />
        )}
      </main>

      {showInfo && wide && (
        <aside
          className="w-80 shrink-0 border-l"
          aria-label="Conversation details"
        >
          <InfoPanel
            key={activeId}
            conversationId={activeId}
            onClose={closeInfo}
          />
        </aside>
      )}
      {!wide && (
        <Sheet open={showInfo} onOpenChange={(o) => !o && closeInfo()}>
          <SheetContent hideClose aria-describedby={undefined}>
            <SheetTitle className="sr-only">Conversation details</SheetTitle>
            <SheetDescription className="sr-only">
              Members, shared media and settings
            </SheetDescription>
            {activeId && (
              <InfoPanel
                key={activeId}
                conversationId={activeId}
                onClose={closeInfo}
              />
            )}
          </SheetContent>
        </Sheet>
      )}

      <NewChatDialog open={newChatOpen} onOpenChange={setNewChatOpen} />
      <Lightbox />
      <Outlet />
    </div>
  );
}

function EmptyState({ onNewChat }: { onNewChat: () => void }) {
  return (
    <div className="chat-bg flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-xl shadow-indigo-500/25">
        <MessageCircle className="h-9 w-9" />
      </span>
      <div className="space-y-1.5">
        <h2 className="text-2xl font-semibold tracking-tight">Your messages</h2>
        <p className="mx-auto max-w-xs text-sm text-muted-foreground">
          Pick a conversation from the list, or start a new one. Reactions,
          replies, photos and files all work here.
        </p>
      </div>
      <Button onClick={onNewChat} className="gap-2 rounded-full px-6">
        <SquarePen /> New chat
      </Button>
    </div>
  );
}
