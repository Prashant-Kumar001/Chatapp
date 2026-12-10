import { Forward, Loader2, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { errorMessage } from "@/lib/api";
import {
  conversationTitle,
  isGroupAdmin,
  messageSummary,
  otherUser,
} from "@/lib/conversation";
import type { Conversation, Message } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";

const MAX_TARGETS = 5;

/** Chats where a copy could actually be posted: not a request, not blocked, not a read-only group. */
const canForwardTo = (c: Conversation, meId: string) => {
  if (c.status !== "active") return false;
  if (c.isGroup) return !(c.onlyAdminsMessage && !isGroupAdmin(c, meId));
  const other = otherUser(c, meId);
  return !c.blockedByMe && !other?.deleted;
};

export function ForwardDialog({
  message,
  fromId,
  onClose,
}: {
  message: Message | null;
  fromId: string;
  onClose: () => void;
}) {
  const meId = useAuthStore((s) => s.user?.id ?? "");
  const conversations = useChatStore((s) => s.conversations);
  const forwardMessage = useChatStore((s) => s.forwardMessage);

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!message) {
      setQuery("");
      setSelected([]);
      setErrors({});
      setSending(false);
    }
  }, [message]);

  const targets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter(
      (c) =>
        canForwardTo(c, meId) &&
        (!q || conversationTitle(c, meId).toLowerCase().includes(q)),
    );
  }, [conversations, meId, query]);

  const toggle = (id: string) =>
    setSelected((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      if (cur.length >= MAX_TARGETS) {
        toast.error(`You can forward to up to ${MAX_TARGETS} chats at once`);
        return cur;
      }
      return [...cur, id];
    });

  const send = async () => {
    if (!message || sending || selected.length === 0) return;
    setSending(true);
    try {
      const results = await forwardMessage(fromId, message.id, selected);
      const nameOfConv = (id: string) => {
        const c = conversations.find((x) => x.id === id);
        return c ? conversationTitle(c, meId) : "a chat";
      };
      const okIds = results.filter((r) => r.ok).map((r) => r.conversationId);
      const failed = results.filter((r) => !r.ok);
      if (okIds.length > 0) {
        toast.success(`Forwarded to ${okIds.map(nameOfConv).join(", ")}`);
      }
      if (failed.length === 0) {
        onClose();
        return;
      }
      // Keep the dialog open on the chats that failed so the reasons can be read.
      setSelected(failed.map((f) => f.conversationId));
      setErrors(
        Object.fromEntries(
          failed.map((f) => [
            f.conversationId,
            f.error ?? "Couldn't forward to this chat",
          ]),
        ),
      );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={!!message} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Forward message</DialogTitle>
          <DialogDescription>
            Choose up to {MAX_TARGETS} chats to send a copy to.
          </DialogDescription>
        </DialogHeader>

        {message && (
          <p className="line-clamp-2 break-words rounded-xl border-l-4 border-primary bg-primary/5 px-3 py-2 text-sm text-muted-foreground">
            {messageSummary(message)}
          </p>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
            className="pl-9"
          />
        </div>

        <ScrollArea className="h-64 rounded-lg border">
          <ul className="p-1" aria-label="Chats">
            {targets.length === 0 ? (
              <li className="px-3 py-8 text-center text-sm text-muted-foreground">
                No chats to forward to.
              </li>
            ) : (
              targets.map((c) => {
                const other = c.isGroup ? undefined : otherUser(c, meId);
                const title = conversationTitle(c, meId);
                const checked = selected.includes(c.id);
                return (
                  <li key={c.id}>
                    <label
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-accent/70",
                        checked && "bg-accent/60",
                      )}
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggle(c.id)}
                        aria-label={`Forward to ${title}`}
                      />
                      <UserAvatar
                        id={other?.id ?? c.id}
                        name={title}
                        group={c.isGroup}
                        src={c.isGroup ? c.avatarUrl : other?.avatarUrl}
                        className="h-9 w-9"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {title}
                        </span>
                        {errors[c.id] && (
                          <span className="block truncate text-xs text-destructive">
                            {errors[c.id]}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })
            )}
          </ul>
        </ScrollArea>

        <Button onClick={send} disabled={selected.length === 0 || sending}>
          {sending ? <Loader2 className="animate-spin" /> : <Forward />}
          {selected.length > 0
            ? `Forward to ${selected.length} ${selected.length === 1 ? "chat" : "chats"}`
            : "Forward"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
