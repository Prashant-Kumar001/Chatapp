import { Loader2, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { errorMessage } from "@/lib/api";
import { conversationTitle, messageSummary } from "@/lib/conversation";
import type { StarItem } from "@/lib/types";
import { formatListTime } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";

/** Everything I starred, across all chats. Tapping one opens the chat at that message. */
export function StarredDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const meId = useAuthStore((s) => s.user?.id ?? "");
  const conversations = useChatStore((s) => s.conversations);
  const starredIds = useChatStore((s) => s.starred);
  const fetchStarred = useChatStore((s) => s.fetchStarred);
  const toggleStar = useChatStore((s) => s.toggleStar);
  const jumpTo = useChatStore((s) => s.jumpTo);

  const [items, setItems] = useState<StarItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setItems(null);
    setFailed(false);
    fetchStarred().then(
      (list) => !cancelled && setItems(list),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [open, fetchStarred]);

  // Unstarring here (or from another tab) removes the row straight away.
  const shown = (items ?? []).filter((i) => starredIds[i.messageId]);

  const openItem = async (item: StarItem) => {
    onOpenChange(false);
    try {
      await jumpTo(item.conversationId, item.messageId);
      if (useChatStore.getState().activeId !== item.conversationId) navigate(`/c/${item.conversationId}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Starred messages</DialogTitle>
          <DialogDescription>Your private bookmarks. Only you can see them.</DialogDescription>
        </DialogHeader>

        <ScrollArea className="h-80 rounded-lg border">
          {items === null && !failed ? (
            <div className="flex h-72 items-center justify-center text-muted-foreground" role="status">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="sr-only">Loading starred messages</span>
            </div>
          ) : failed ? (
            <div className="px-4 py-12 text-center text-sm text-muted-foreground">Couldn't load starred messages.</div>
          ) : shown.length === 0 ? (
            <div className="flex h-72 flex-col items-center justify-center gap-2 px-6 text-center text-muted-foreground">
              <Star className="h-7 w-7" />
              <p className="text-sm">No starred messages yet. Open a message's menu and choose Star.</p>
            </div>
          ) : (
            <ul className="p-1" aria-label="Starred messages">
              {shown.map((item) => {
                const conv = conversations.find((c) => c.id === item.conversationId);
                const sender = item.message.sender === meId ? "You" : (item.message.senderName ?? "Someone");
                return (
                  <li key={item.messageId} className="group flex items-start gap-1 rounded-lg hover:bg-accent/60">
                    <button
                      type="button"
                      onClick={() => void openItem(item)}
                      className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                        <span className="truncate font-medium text-foreground">
                          {sender}
                          {conv && <span className="font-normal text-muted-foreground"> · {conversationTitle(conv, meId)}</span>}
                        </span>
                        <span className="shrink-0">{formatListTime(item.message.createdAt)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 break-words text-sm">{messageSummary(item.message)}</span>
                    </button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="mt-1 h-8 w-8 shrink-0 rounded-full text-muted-foreground"
                      aria-label="Remove from starred"
                      title="Unstar"
                      onClick={() =>
                        toggleStar(item.conversationId, item.messageId, false).catch((err) => toast.error(errorMessage(err)))
                      }
                    >
                      <Star className="fill-current" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
