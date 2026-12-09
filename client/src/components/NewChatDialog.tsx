import { Loader2, Lock, Search, UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage } from "@/lib/api";
import type { User } from "@/lib/types";
import { useChatStore } from "@/store/chat";

type Mode = "direct" | "group";

export function NewChatDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const online = useChatStore((s) => s.online);
  const startDirect = useChatStore((s) => s.startDirect);
  const createGroup = useChatStore((s) => s.createGroup);

  const [mode, setMode] = useState<Mode>("direct");
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<Map<string, User>>(new Map());
  const [groupName, setGroupName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Reset whenever the dialog closes.
  useEffect(() => {
    if (!open) {
      setMode("direct");
      setQuery("");
      setUsers([]);
      setSelected(new Map());
      setGroupName("");
      setSubmitting(false);
    }
  }, [open]);

  // Debounced search; `cancelled` drops responses that arrive out of order.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const result = await api.get<User[]>(
          `/users?q=${encodeURIComponent(query)}`,
        );
        if (!cancelled) setUsers(result);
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
  }, [query, open]);

  const openConversation = (id: string) => {
    onOpenChange(false);
    navigate(`/c/${id}`);
  };

  const pickDirect = async (user: User) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      openConversation(await startDirect(user.id));
    } catch (err) {
      toast.error(errorMessage(err));
      setSubmitting(false);
    }
  };

  const toggle = (user: User, checked: boolean) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (checked) next.set(user.id, user);
      else next.delete(user.id);
      return next;
    });

  const submitGroup = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      openConversation(
        await createGroup(groupName.trim(), [...selected.keys()]),
      );
    } catch (err) {
      toast.error(errorMessage(err));
      setSubmitting(false);
    }
  };

  const canCreate =
    groupName.trim().length > 0 && selected.size >= 2 && !submitting;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Start a conversation</DialogTitle>
          <DialogDescription>
            Message one person, or bring a few together in a group.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="direct" className="gap-2">
              <UserPlus className="h-4 w-4" /> Direct message
            </TabsTrigger>
            <TabsTrigger value="group" className="gap-2">
              <Users className="h-4 w-4" /> New group
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {mode === "group" && (
          <div className="space-y-2">
            <Label htmlFor="group-name">Group name</Label>
            <Input
              id="group-name"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              maxLength={60}
              placeholder="Weekend plans"
            />
          </div>
        )}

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

        <ScrollArea className="h-64 rounded-md border">
          {users.length === 0 ? (
            <div className="flex h-64 items-center justify-center px-6 text-center text-sm text-muted-foreground">
              {searching ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : query ? (
                "No one matches that search."
              ) : (
                "No other people have signed up yet. Create a second account in another browser to try it out."
              )}
            </div>
          ) : (
            <ul className="p-1">
              {users.map((u) => (
                <li key={u.id}>
                  {mode === "direct" ? (
                    <button
                      type="button"
                      onClick={() => pickDirect(u)}
                      disabled={submitting}
                      className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-accent disabled:opacity-60"
                    >
                      <UserAvatar
                        id={u.id}
                        name={u.displayName}
                        online={online[u.id]}
                        src={u.avatarUrl}
                        className="h-9 w-9"
                      />
                      <Person user={u} />
                    </button>
                  ) : (
                    <label className="flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-accent">
                      <Checkbox
                        checked={selected.has(u.id)}
                        onCheckedChange={(c) => toggle(u, c === true)}
                        aria-label={`Add ${u.displayName}`}
                      />
                      <UserAvatar
                        id={u.id}
                        name={u.displayName}
                        online={online[u.id]}
                        src={u.avatarUrl}
                        className="h-9 w-9"
                      />
                      <Person user={u} />
                    </label>
                  )}
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>

        {mode === "group" && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {selected.size === 0
                ? "Pick at least 2 people"
                : `${selected.size} selected${selected.size < 2 ? " — add one more" : ""}`}
            </p>
            <Button onClick={submitGroup} disabled={!canCreate}>
              {submitting && <Loader2 className="animate-spin" />}
              Create group
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Person({ user }: { user: User }) {
  return (
    <span className="min-w-0">
      <span className="flex items-center gap-1 text-sm font-medium">
        <span className="truncate">{user.displayName}</span>
        {user.isPrivate && (
          <Lock
            className="h-3 w-3 shrink-0 text-muted-foreground"
            aria-label="Private account"
          />
        )}
      </span>
      <span className="block truncate text-xs text-muted-foreground">
        @{user.username}
        {user.status ? ` · ${user.status}` : ""}
        {user.isPrivate && " · Private, they'll need to accept"}
      </span>
    </span>
  );
}
