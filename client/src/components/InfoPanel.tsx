import {
  Bell,
  BellOff,
  Camera,
  Archive,
  ArchiveRestore,
  Ban,
  Check,
  Crown,
  Download,
  FileText,
  Flag,
  Link2,
  Loader2,
  LogOut,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Shield,
  ShieldOff,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AddMembersDialog } from "@/components/AddMembersDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ReportDialog } from "@/components/ReportDialog";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage } from "@/lib/api";
import { useChatPrefs } from "@/lib/chatPrefs";
import { conversationTitle, isGroupAdmin, otherUser } from "@/lib/conversation";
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
  const setAdmin = useChatStore((s) => s.setAdmin);
  const setInvite = useChatStore((s) => s.setInvite);
  const updateGroup = useChatStore((s) => s.updateGroup);
  const uploadGroupAvatar = useChatStore((s) => s.uploadGroupAvatar);
  const removeGroupAvatar = useChatStore((s) => s.removeGroupAvatar);
  const setBlocked = useChatStore((s) => s.setBlocked);
  const muted = useNotifyStore((s) => s.muted.includes(conversationId));
  const toggleMuted = useNotifyStore((s) => s.toggleMuted);
  const openImage = useLightbox((s) => s.open);
  const prefs = useChatPrefs(conversationId);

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
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState("");
  const [savingDesc, setSavingDesc] = useState(false);
  const [adminOnlyBusy, setAdminOnlyBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [resetInviteOpen, setResetInviteOpen] = useState(false);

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

  useEffect(() => {
    setRenaming(false);
    setEditingDesc(false);
  }, [conversationId]);

  if (!conv) return null;

  const title = conversationTitle(conv, meId);
  const other = conv.isGroup ? undefined : otherUser(conv, meId);
  const isAdmin = isGroupAdmin(conv, meId);
  const isOwner = conv.isGroup && conv.admin === meId;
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

  const pickGroupPhoto = async (file: File | undefined) => {
    if (photoInput.current) photoInput.current.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/"))
      return void toast.error("Choose an image (JPG, PNG, WebP or GIF)");
    if (file.size > 5 * 1024 * 1024)
      return void toast.error("That photo is over 5 MB");
    setPhotoBusy(true);
    try {
      await uploadGroupAvatar(conv.id, file);
      toast.success("Group photo updated");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPhotoBusy(false);
    }
  };
  const dropGroupPhoto = async () => {
    setPhotoBusy(true);
    try {
      await removeGroupAvatar(conv.id);
      toast.success("Group photo removed");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPhotoBusy(false);
    }
  };
  const saveDescription = async () => {
    setSavingDesc(true);
    try {
      await updateGroup(conv.id, { description: descDraft.trim() });
      setEditingDesc(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingDesc(false);
    }
  };
  const toggleAdminOnly = async (next: boolean) => {
    setAdminOnlyBusy(true);
    try {
      await updateGroup(conv.id, { onlyAdminsMessage: next });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setAdminOnlyBusy(false);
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
            src={conv.isGroup ? conv.avatarUrl : other?.avatarUrl}
            className="h-20 w-20 text-2xl"
          />
          {isAdmin && (
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-xs"
                disabled={photoBusy}
                onClick={() => photoInput.current?.click()}
              >
                {photoBusy ? <Loader2 className="animate-spin" /> : <Camera />}{" "}
                {conv.avatarUrl ? "Change photo" : "Add photo"}
              </Button>
              {conv.avatarUrl && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  disabled={photoBusy}
                  onClick={() => void dropGroupPhoto()}
                >
                  Remove
                </Button>
              )}
              <input
                ref={photoInput}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="sr-only"
                aria-label="Group photo file"
                onChange={(e) => void pickGroupPhoto(e.target.files?.[0])}
              />
            </div>
          )}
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
          {other?.status && (
            <p className="max-w-full break-words rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              {other.status}
            </p>
          )}
          {other?.bio && (
            <p className="max-w-full whitespace-pre-wrap break-words rounded-lg bg-secondary/60 px-3 py-2 text-sm">
              {other.bio}
            </p>
          )}
        </section>

        {/* group description and posting rules */}
        {conv.isGroup && (
          <section
            className="space-y-3 border-t px-4 py-4"
            aria-label="About this group"
          >
            <div>
              <div className="mb-1 flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Description
                </h4>
                {isAdmin && !editingDesc && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    aria-label="Edit description"
                    onClick={() => {
                      setDescDraft(conv.description ?? "");
                      setEditingDesc(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
              {editingDesc ? (
                <div className="space-y-2">
                  <Textarea
                    autoFocus
                    value={descDraft}
                    maxLength={200}
                    rows={3}
                    aria-label="Group description"
                    onChange={(e) => setDescDraft(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === "Escape" && setEditingDesc(false)
                    }
                    placeholder="What is this group about?"
                    className="resize-none"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">
                      {descDraft.length}/200
                    </span>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingDesc(false)}
                        disabled={savingDesc}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => void saveDescription()}
                        disabled={savingDesc}
                      >
                        {savingDesc && <Loader2 className="animate-spin" />}{" "}
                        Save
                      </Button>
                    </div>
                  </div>
                </div>
              ) : conv.description ? (
                <p className="whitespace-pre-wrap break-words text-sm">
                  {conv.description}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {isAdmin
                    ? "Add a description so people know what this group is for."
                    : "No description yet."}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  Only admins can send messages
                </p>
                <p className="text-xs text-muted-foreground">
                  Good for announcements. Everyone can still read and react.
                </p>
              </div>
              {isAdmin ? (
                <Switch
                  checked={!!conv.onlyAdminsMessage}
                  onCheckedChange={(v) => void toggleAdminOnly(v)}
                  disabled={adminOnlyBusy}
                  aria-label="Only admins can send messages"
                />
              ) : (
                <span
                  className={
                    conv.onlyAdminsMessage
                      ? "text-xs font-semibold text-primary"
                      : "text-xs font-medium text-muted-foreground"
                  }
                >
                  {conv.onlyAdminsMessage ? "On" : "Off"}
                </span>
              )}
            </div>
          </section>
        )}

        {/* invite link: admins only (the server only sends the code to them) */}
        {conv.isGroup && isAdmin && (
          <section
            className="space-y-2 border-t px-4 py-4"
            aria-label="Invite link"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Invite link
              </h4>
              {!conv.inviteCode && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={inviteBusy}
                  onClick={async () => {
                    setInviteBusy(true);
                    try {
                      await setInvite(conv.id, "create");
                    } catch (err) {
                      toast.error(errorMessage(err));
                    } finally {
                      setInviteBusy(false);
                    }
                  }}
                >
                  {inviteBusy ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Link2 />
                  )}{" "}
                  Create link
                </Button>
              )}
            </div>
            {conv.inviteCode ? (
              <>
                <p
                  className="break-all rounded-lg bg-secondary/60 px-3 py-2 text-xs"
                  data-testid="invite-url"
                >
                  {`${window.location.origin}/join/${conv.inviteCode}`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(
                          `${window.location.origin}/join/${conv.inviteCode}`,
                        )
                        .then(() => toast.success("Invite link copied"))
                        .catch(() =>
                          toast.error(
                            "Couldn't copy — select the link and copy it",
                          ),
                        );
                    }}
                  >
                    Copy link
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setResetInviteOpen(true)}
                  >
                    Reset
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={inviteBusy}
                    onClick={async () => {
                      setInviteBusy(true);
                      try {
                        await setInvite(conv.id, "revoke");
                        toast.success("Invite link turned off");
                      } catch (err) {
                        toast.error(errorMessage(err));
                      } finally {
                        setInviteBusy(false);
                      }
                    }}
                  >
                    Turn off
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Anyone signed in with this link can join the group.
                </p>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                No active link. Create one to let people join without being
                added.
              </p>
            )}
          </section>
        )}

        {/* list placement is personal: nobody else sees that I pinned or archived this chat */}
        <section className="space-y-0.5 border-t px-4 py-3">
          <button
            type="button"
            onClick={prefs.togglePin}
            aria-pressed={prefs.pinned}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-accent/60"
          >
            {prefs.pinned ? (
              <PinOff className="h-4 w-4 text-muted-foreground" />
            ) : (
              <Pin className="h-4 w-4 text-muted-foreground" />
            )}
            <span className="flex-1 text-left">
              {prefs.pinned ? "Unpin chat" : "Pin chat to top"}
            </span>
          </button>
          <button
            type="button"
            onClick={prefs.toggleArchive}
            aria-pressed={prefs.archived}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-accent/60"
          >
            {prefs.archived ? (
              <ArchiveRestore className="h-4 w-4 text-muted-foreground" />
            ) : (
              <Archive className="h-4 w-4 text-muted-foreground" />
            )}
            <span className="flex-1 text-left">
              {prefs.archived ? "Unarchive chat" : "Archive chat"}
            </span>
          </button>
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
                  {(conv.admin === p.id || conv.admins?.includes(p.id)) && (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      <Crown className="h-3 w-3" />{" "}
                      {conv.admin === p.id ? "Owner" : "Admin"}
                    </span>
                  )}
                  {(() => {
                    const targetIsOwner = conv.admin === p.id;
                    const targetIsAdmin = isGroupAdmin(conv, p.id);
                    const mine = p.id === meId;
                    // What I may do to this person: admins manage regular members, the owner manages admins,
                    // and a non-owner admin can step down.
                    const canPromote = isAdmin && !targetIsAdmin;
                    const canDemote =
                      targetIsAdmin && !targetIsOwner && (isOwner || mine);
                    const canRemove =
                      isAdmin &&
                      !mine &&
                      !targetIsOwner &&
                      (!targetIsAdmin || isOwner);
                    if (!canPromote && !canDemote && !canRemove) return null;
                    return (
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
                          {canPromote && (
                            <DropdownMenuItem
                              onSelect={() =>
                                setAdmin(conv.id, p.id, true).then(
                                  () =>
                                    void toast.success(
                                      `${p.displayName} is now an admin`,
                                    ),
                                  (err) => void toast.error(errorMessage(err)),
                                )
                              }
                            >
                              <Shield /> Make admin
                            </DropdownMenuItem>
                          )}
                          {canDemote && (
                            <DropdownMenuItem
                              onSelect={() =>
                                setAdmin(conv.id, p.id, false).then(
                                  () =>
                                    void toast.success(
                                      mine
                                        ? "You stepped down as admin"
                                        : `${p.displayName} is no longer an admin`,
                                    ),
                                  (err) => void toast.error(errorMessage(err)),
                                )
                              }
                            >
                              <ShieldOff />{" "}
                              {mine ? "Step down as admin" : "Remove as admin"}
                            </DropdownMenuItem>
                          )}
                          {canRemove && (
                            <DropdownMenuItem
                              destructive
                              onSelect={() => setRemoveTarget(p)}
                            >
                              <UserMinus /> Remove from group
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    );
                  })()}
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
            <Button
              variant="ghost"
              className="mt-2 w-full justify-center gap-2 text-muted-foreground"
              onClick={() => setReportOpen(true)}
            >
              <Flag /> Report {other.displayName.split(" ")[0]}
            </Button>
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
          isOwner && conv.participants.length > 1
            ? "You're the group owner. The longest-serving admin (or else another member) takes over when you leave. You won't see new messages."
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
      {other && (
        <ReportDialog
          open={reportOpen}
          onOpenChange={setReportOpen}
          userId={other.id}
          userName={other.displayName}
        />
      )}
      <ConfirmDialog
        open={resetInviteOpen}
        onOpenChange={setResetInviteOpen}
        title="Reset invite link?"
        description="The current link stops working right away and a new one is created."
        confirmLabel="Reset link"
        onConfirm={async () => {
          try {
            await setInvite(conv.id, "create");
            toast.success("New invite link created");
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
