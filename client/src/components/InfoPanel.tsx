import {
  Bell,
  BellOff,
  Ban,
  Check,
  Crown,
  Download,
  FileText,
  Loader2,
  LogOut,
  MoreHorizontal,
  Pencil,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AddMembersDialog } from "@/components/AddMembersDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage } from "@/lib/api";
import { conversationTitle, otherUser } from "@/lib/conversation";
import { formatBytes } from "@/lib/format";
import type { Message, User } from "@/lib/types";
import { downloadUrl, previewUrl } from "@/lib/upload";
import { formatLastSeen, formatListTime } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";
import { useLightbox } from "@/store/lightbox";
import { useNotifyStore } from "@/store/notify";

type MediaTab = "image" | "file";

export function InfoPanel({
  conversationId,
  onClose,
}: {
  conversationId: string;
  onClose: () => void;
}) {
  const meId = useAuthStore((s) => s.user?.id ?? "");
  const conv = useChatStore((s) =>
    s.conversations.find((c) => c.id === conversationId),
  );
  const online = useChatStore((s) => s.online);
  const lastSeenMap = useChatStore((s) => s.lastSeen);
  const renameGroup = useChatStore((s) => s.renameGroup);
  const removeMember = useChatStore((s) => s.removeMember);
  const setBlocked = useChatStore((s) => s.setBlocked);
  const muted = useNotifyStore((s) => s.muted.includes(conversationId));
  const toggleMuted = useNotifyStore((s) => s.toggleMuted);
  const openImage = useLightbox((s) => s.open);

  const [tab, setTab] = useState<MediaTab>("image");
  const [media, setMedia] = useState<Message[] | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [unblocking, setUnblocking] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<User | null>(null);

  const lastId = conv?.lastMessage?.id;
  const lastDeleted = conv?.lastMessage?.deleted;

  // Reload shared media when the conversation changes or a new message (maybe an upload) lands.
  useEffect(() => {
    let cancelled = false;
    api
      .get<Message[]>(`/conversations/${conversationId}/media`)
      .then((rows) => !cancelled && setMedia(rows))
      .catch(() => !cancelled && setMedia([]));
    return () => {
      cancelled = true;
    };
  }, [conversationId, lastId, lastDeleted]);

  useEffect(() => setRenaming(false), [conversationId]);

  if (!conv) return null;

  const title = conversationTitle(conv, meId);
  const other = conv.isGroup ? undefined : otherUser(conv, meId);
  const isAdmin = conv.isGroup && conv.admin === meId;
  const images = media?.filter((m) => m.attachment?.kind === "image") ?? [];
  const files = media?.filter((m) => m.attachment?.kind === "file") ?? [];

  const startRename = () => {
    setNameDraft(conv.name ?? "");
    setRenaming(true);
  };
  const saveName = async () => {
    const name = nameDraft.trim();
    if (!name || name === conv.name) {
      setRenaming(false);
      return;
    }
    setSavingName(true);
    try {
      await renameGroup(conv.id, name);
      setRenaming(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingName(false);
    }
  };

  const subtitle = conv.isGroup
    ? `${conv.participants.length} members`
    : other && online[other.id]
      ? "online"
      : formatLastSeen(
          other ? (lastSeenMap[other.id] ?? other.lastSeen) : undefined,
        );

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="text-sm font-semibold">
          {conv.isGroup ? "Group details" : "Contact details"}
        </h2>
        <Button
          size="icon"
          variant="ghost"
          className="h-8 w-8"
          onClick={onClose}
          aria-label="Close details"
        >
          <X />
        </Button>
      </div>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        {/* identity */}
        <section className="flex flex-col items-center gap-2 px-6 pb-5 pt-6 text-center">
          <UserAvatar
            id={other?.id ?? conv.id}
            name={title}
            group={conv.isGroup}
            online={other ? online[other.id] : false}
            src={other?.avatarUrl}
            className="h-20 w-20 text-2xl"
          />
          {renaming ? (
            <form
              className="flex w-full items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                void saveName();
              }}
            >
              <Input
                autoFocus
                value={nameDraft}
                maxLength={60}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setRenaming(false)}
                aria-label="Group name"
                className="h-9"
              />
              <Button
                type="submit"
                size="icon"
                className="h-9 w-9 shrink-0"
                disabled={savingName}
                aria-label="Save name"
              >
                {savingName ? <Loader2 className="animate-spin" /> : <Check />}
              </Button>
            </form>
          ) : (
            <div className="flex max-w-full items-center gap-1">
              <h3 className="truncate text-lg font-semibold">{title}</h3>
              {isAdmin && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 shrink-0"
                  onClick={startRename}
                  aria-label="Rename group"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
          <p className="text-sm text-muted-foreground">{subtitle}</p>
          {other && !other.deleted && (
            <p className="text-xs text-muted-foreground">@{other.username}</p>
          )}
          {other?.bio && (
            <p className="max-w-full whitespace-pre-wrap break-words rounded-lg bg-secondary/60 px-3 py-2 text-sm">
              {other.bio}
            </p>
          )}
        </section>

        {/* notifications are per device and per chat */}
        <section className="border-t px-4 py-3">
          <button
            type="button"
            onClick={() => toggleMuted(conv.id)}
            aria-pressed={muted}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-accent/60"
          >
            {muted ? (
              <BellOff className="h-4 w-4 text-muted-foreground" />
            ) : (
              <Bell className="h-4 w-4 text-muted-foreground" />
            )}
            <span className="flex-1 text-left">Mute notifications</span>
            <span
              className={
                muted
                  ? "text-xs font-semibold text-primary"
                  : "text-xs font-medium text-muted-foreground"
              }
            >
              {muted ? "On" : "Off"}
            </span>
          </button>
        </section>

        {/* members */}
        {conv.isGroup && (
          <section className="border-t px-3 py-4" aria-label="Members">
            <div className="mb-2 flex items-center justify-between px-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Members · {conv.participants.length}
              </h4>
              {isAdmin && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 gap-1 px-2 text-xs"
                  onClick={() => setAddOpen(true)}
                >
                  <UserPlus className="h-3.5 w-3.5" /> Add
                </Button>
              )}
            </div>
            <ul>
              {conv.participants.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-accent/50"
                >
                  <UserAvatar
                    id={p.id}
                    name={p.displayName}
                    online={online[p.id]}
                    src={p.avatarUrl}
                    className="h-9 w-9"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {p.displayName}
                      {p.id === meId && (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          (You)
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      @{p.username}
                    </p>
                  </div>
                  {conv.admin === p.id && (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      <Crown className="h-3 w-3" /> Admin
                    </span>
                  )}
                  {isAdmin && p.id !== meId && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`Options for ${p.displayName}`}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          destructive
                          onSelect={() => setRemoveTarget(p)}
                        >
                          <UserMinus /> Remove from group
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* shared media */}
        <section className="border-t px-4 py-4" aria-label="Shared media">
          <Tabs value={tab} onValueChange={(v) => setTab(v as MediaTab)}>
            <TabsList className="grid h-9 w-full grid-cols-2">
              <TabsTrigger value="image">
                Photos{media ? ` · ${images.length}` : ""}
              </TabsTrigger>
              <TabsTrigger value="file">
                Files{media ? ` · ${files.length}` : ""}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="mt-3">
            {media === null ? (
              <div className="flex justify-center py-6 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : tab === "image" ? (
              images.length === 0 ? (
                <Empty>No photos shared yet.</Empty>
              ) : (
                <ul className="grid grid-cols-3 gap-1.5">
                  {images.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => m.attachment && openImage(m.attachment)}
                        aria-label={`Open ${m.attachment?.name ?? "photo"}`}
                        className="block aspect-square w-full overflow-hidden rounded-lg bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <img
                          src={previewUrl(m.attachment?.url ?? "", 320)}
                          alt={m.attachment?.name ?? ""}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform hover:scale-105"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : files.length === 0 ? (
              <Empty>No files shared yet.</Empty>
            ) : (
              <ul className="space-y-1">
                {files.map((m) => (
                  <li key={m.id}>
                    <a
                      href={
                        m.attachment ? downloadUrl(m.attachment) : undefined
                      }
                      download={m.attachment?.name}
                      className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-accent/60"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <FileText className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {m.attachment?.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {formatBytes(m.attachment?.size ?? 0)} ·{" "}
                          {formatListTime(m.createdAt)}
                        </span>
                      </span>
                      <Download className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {other && !other.deleted && (
          <section className="border-t px-4 py-4">
            {conv.blockedByMe ? (
              <Button
                variant="outline"
                className="w-full justify-center gap-2"
                disabled={unblocking}
                onClick={async () => {
                  setUnblocking(true);
                  try {
                    await setBlocked(other.id, false);
                    toast.success(`${other.displayName} is unblocked`);
                  } catch (err) {
                    toast.error(errorMessage(err));
                  } finally {
                    setUnblocking(false);
                  }
                }}
              >
                {unblocking ? <Loader2 className="animate-spin" /> : <Ban />}{" "}
                Unblock {other.displayName.split(" ")[0]}
              </Button>
            ) : (
              <Button
                variant="outline"
                className="w-full justify-center gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setBlockOpen(true)}
              >
                <Ban /> Block {other.displayName.split(" ")[0]}
              </Button>
            )}
          </section>
        )}

        {conv.isGroup && (
          <section className="border-t px-4 py-4">
            <Button
              variant="outline"
              className="w-full justify-center gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setLeaveOpen(true)}
            >
              <LogOut /> Leave group
            </Button>
          </section>
        )}
      </div>

      {conv.isGroup && (
        <AddMembersDialog
          conversation={conv}
          open={addOpen}
          onOpenChange={setAddOpen}
        />
      )}

      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title="Leave this group?"
        description={
          isAdmin && conv.participants.length > 1
            ? "You're the admin. Another member will take over when you leave. You won't see new messages."
            : "You won't see new messages from this group anymore."
        }
        confirmLabel="Leave group"
        onConfirm={async () => {
          try {
            await removeMember(conv.id, meId);
          } catch (err) {
            toast.error(errorMessage(err));
            throw err;
          }
        }}
      />
      <ConfirmDialog
        open={blockOpen}
        onOpenChange={setBlockOpen}
        title={`Block ${other?.displayName ?? "this person"}?`}
        description="They won't be able to message you or find you in search, and you won't be able to message them. They aren't told. You can unblock them any time."
        confirmLabel="Block"
        onConfirm={async () => {
          if (!other) return;
          try {
            await setBlocked(other.id, true);
            toast.success(`${other.displayName} is blocked`);
          } catch (err) {
            toast.error(errorMessage(err));
            throw err;
          }
        }}
      />
      <ConfirmDialog
        open={!!removeTarget}
        onOpenChange={(o) => !o && setRemoveTarget(null)}
        title={`Remove ${removeTarget?.displayName ?? "this person"}?`}
        description="They'll lose access to the conversation and its history."
        confirmLabel="Remove"
        onConfirm={async () => {
          if (!removeTarget) return;
          try {
            await removeMember(conv.id, removeTarget.id);
          } catch (err) {
            toast.error(errorMessage(err));
            throw err;
          }
        }}
      />
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg bg-secondary/60 px-3 py-6 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}
