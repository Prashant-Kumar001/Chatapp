import { Loader2, Search } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { api, errorMessage } from "@/lib/api";
import { conversationTitle, messageSummary } from "@/lib/conversation";
import type { Message } from "@/lib/types";
import { formatListTime } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";

interface Hit {
  conversationId: string;
  message: Message;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Wraps each occurrence of `q` in <mark>. */
function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRe(q)})`, "ig"));
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded bg-primary/20 px-0.5 text-foreground">
            {p}
          </mark>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

/** Search the text of every chat I'm in. Picking a result opens that chat at the message. */
export function SearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const meId = useAuthStore((s) => s.user?.id ?? "");
  const conversations = useChatStore((s) => s.conversations);
  const jumpTo = useChatStore((s) => s.jumpTo);

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const q = query.trim();

  useEffect(() => {
    if (!open) {
      setQuery("");
      setHits(null);
    }
  }, [open]);

  // Debounced, and stale answers are dropped if the text changed again.
  useEffect(() => {
    if (q.length < 2) {
      setHits(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      api
        .get<{ items: Hit[] }>(`/search?q=${encodeURIComponent(q)}`)
        .then(({ items }) => !cancelled && setHits(items))
        .catch((err) => !cancelled && toast.error(errorMessage(err)))
        .finally(() => !cancelled && setLoading(false));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  const openHit = async (hit: Hit) => {
    onOpenChange(false);
    try {
      await jumpTo(hit.conversationId, hit.message.id);
      if (useChatStore.getState().activeId !== hit.conversationId) navigate(`/c/${hit.conversationId}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Search messages</DialogTitle>
          <DialogDescription>Looks through the text of all your chats.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search messages"
            aria-label="Search messages"
            className="pl-9"
          />
          {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
        </div>

        <ScrollArea className="h-80 rounded-lg border">
          {hits === null ? (
            <p className="px-6 py-16 text-center text-sm text-muted-foreground">
              {q.length === 1 ? "Keep typing…" : "Type at least 2 letters to search."}
            </p>
          ) : hits.length === 0 ? (
            <p className="px-6 py-16 text-center text-sm text-muted-foreground">No messages match “{q}”.</p>
          ) : (
            <ul className="p-1" aria-label="Search results">
              {hits.map((h) => {
                const conv = conversations.find((c) => c.id === h.conversationId);
                const sender = h.message.sender === meId ? "You" : (h.message.senderName ?? "Someone");
                return (
                  <li key={h.message.id}>
                    <button
                      type="button"
                      onClick={() => void openHit(h)}
                      className="block w-full rounded-lg px-3 py-2 text-left hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                        <span className="truncate font-medium text-foreground">
                          {conv ? conversationTitle(conv, meId) : "Chat"}
                          <span className="font-normal text-muted-foreground"> · {sender}</span>
                        </span>
                        <span className="shrink-0">{formatListTime(h.message.createdAt)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 break-words text-sm">
                        <Highlight text={messageSummary(h.message)} q={q} />
                      </span>
                    </button>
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
