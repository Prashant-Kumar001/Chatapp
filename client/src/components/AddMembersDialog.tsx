import { Loader2, Search } from "lucide-react";
import { useEffect, useState } from "react";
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
import { api, errorMessage } from "@/lib/api";
import type { Conversation, User } from "@/lib/types";
import { useChatStore } from "@/store/chat";

export function AddMembersDialog({
  conversation,
  open,
  onOpenChange,
}: {
  conversation: Conversation;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const addMembers = useChatStore((s) => s.addMembers);
  const online = useChatStore((s) => s.online);
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  const memberIds = new Set(conversation.participants.map((p) => p.id));
  const remainingRoom = 50 - memberIds.size;

  useEffect(() => {
    if (!open) {
      setQuery("");
      setUsers([]);
      setSelected(new Set());
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const result = await api.get<User[]>(
          `/users?q=${encodeURIComponent(query)}`,
        );
        if (!cancelled) setUsers(result.filter((u) => !memberIds.has(u.id)));
      } catch (err) {
        if (!cancelled) toast.error(errorMessage(err));
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // memberIds is derived from conversation.participants
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, open, conversation.participants]);

  const toggle = (id: string, checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  const submit = async () => {
    setSubmitting(true);
    try {
      await addMembers(conversation.id, [...selected]);
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add people</DialogTitle>
          <DialogDescription>
            They'll see the whole conversation from the moment they join.{" "}
            {remainingRoom} spots left.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people by name or username"
            className="pl-9"
            aria-label="Search people"
          />
        </div>

        <ScrollArea className="h-60 rounded-md border">
          {users.length === 0 ? (
            <div className="flex h-60 items-center justify-center px-6 text-center text-sm text-muted-foreground">
              {searching ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                "No one else to add."
              )}
            </div>
          ) : (
            <ul className="p-1">
              {users.map((u) => (
                <li key={u.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-accent">
                    <Checkbox
                      checked={selected.has(u.id)}
                      disabled={
                        !selected.has(u.id) && selected.size >= remainingRoom
                      }
                      onCheckedChange={(c) => toggle(u.id, c === true)}
                      aria-label={`Add ${u.displayName}`}
                    />
                    <UserAvatar
                      id={u.id}
                      name={u.displayName}
                      online={online[u.id]}
                      src={u.avatarUrl}
                      className="h-9 w-9"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {u.displayName}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        @{u.username}
                        {u.status ? ` · ${u.status}` : ""}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>

        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {selected.size} selected
          </p>
          <Button onClick={submit} disabled={selected.size === 0 || submitting}>
            {submitting && <Loader2 className="animate-spin" />}
            Add to group
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
