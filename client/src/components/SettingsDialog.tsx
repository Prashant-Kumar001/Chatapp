import { Bell, Camera, Loader2, Lock, Trash2, User as UserIcon, Volume2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, errorMessage } from "@/lib/api";
import type { User } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";
import { notificationPermission, playPing, useNotifyStore } from "@/store/notify";

export type SettingsTab = "profile" | "privacy" | "notifications" | "account";

const BIO_MAX = 160;
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab?: SettingsTab;
}

export function SettingsDialog({ open, onOpenChange, tab: initialTab = "profile" }: Props) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-4 overflow-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Your profile, privacy, notifications and account.</DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as SettingsTab)} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="grid h-auto w-full grid-cols-4">
            <TabsTrigger value="profile" className="gap-1.5 px-1.5">
              <UserIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Profile</span>
              <span className="sr-only sm:hidden">Profile</span>
            </TabsTrigger>
            <TabsTrigger value="privacy" className="gap-1.5 px-1.5">
              <Lock className="h-4 w-4" />
              <span className="hidden sm:inline">Privacy</span>
              <span className="sr-only sm:hidden">Privacy</span>
            </TabsTrigger>
            <TabsTrigger value="notifications" className="gap-1.5 px-1.5">
              <Bell className="h-4 w-4" />
              <span className="hidden sm:inline">Alerts</span>
              <span className="sr-only sm:hidden">Notifications</span>
            </TabsTrigger>
            <TabsTrigger value="account" className="gap-1.5 px-1.5">
              <Trash2 className="h-4 w-4" />
              <span className="hidden sm:inline">Account</span>
              <span className="sr-only sm:hidden">Account</span>
            </TabsTrigger>
          </TabsList>

          <div className="thin-scroll -mx-1 mt-4 min-h-0 flex-1 overflow-y-auto px-1">
            <TabsContent value="profile" className="mt-0">
              <ProfileTab />
            </TabsContent>
            <TabsContent value="privacy" className="mt-0">
              <PrivacyTab />
            </TabsContent>
            <TabsContent value="notifications" className="mt-0">
              <NotificationsTab />
            </TabsContent>
            <TabsContent value="account" className="mt-0">
              <AccountTab onDeleted={() => onOpenChange(false)} />
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ profile */

function ProfileTab() {
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const uploadAvatar = useAuthStore((s) => s.uploadAvatar);
  const removeAvatar = useAuthStore((s) => s.removeAvatar);

  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!user) return null;

  const dirty =
    displayName.trim() !== user.displayName || bio.trim() !== (user.bio ?? "") || email.trim().toLowerCase() !== (user.email ?? "");

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const name = displayName.trim();
    const mail = email.trim().toLowerCase();
    if (!name) return toast.error("Display name can't be empty");
    if (mail && !EMAIL_RE.test(mail)) return toast.error("That doesn't look like an email address");
    setSaving(true);
    try {
      await updateProfile({ displayName: name, bio: bio.trim(), email: mail });
      toast.success("Profile saved");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const pickPhoto = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose an image (JPG, PNG, WebP or GIF)");
    if (file.size > AVATAR_MAX_BYTES) return toast.error("That photo is over 5 MB");
    setPhotoBusy(true);
    try {
      await uploadAvatar(file);
      toast.success("Profile photo updated");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPhotoBusy(false);
    }
  };

  const dropPhoto = async () => {
    setPhotoBusy(true);
    try {
      await removeAvatar();
      toast.success("Profile photo removed");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-5" noValidate>
      <div className="flex items-center gap-4">
        <div className="relative">
          <UserAvatar id={user.id} name={user.displayName} src={user.avatarUrl} className="h-20 w-20 text-2xl" />
          {photoBusy && (
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
              <Loader2 className="h-5 w-5 animate-spin" />
            </span>
          )}
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={photoBusy} onClick={() => fileRef.current?.click()}>
              <Camera /> {user.avatarUrl ? "Change photo" : "Upload photo"}
            </Button>
            {user.avatarUrl && (
              <Button type="button" size="sm" variant="ghost" disabled={photoBusy} onClick={dropPhoto}>
                Remove
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">JPG, PNG, WebP or GIF, up to 5 MB.</p>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="sr-only"
            aria-label="Profile photo file"
            onChange={(e) => void pickPhoto(e.target.files?.[0])}
          />
        </div>
      </div>

      <Field label="Username" htmlFor="set-username" hint="Usernames can't be changed.">
        <Input id="set-username" value={`@${user.username}`} readOnly disabled />
      </Field>

      <Field label="Display name" htmlFor="set-name">
        <Input id="set-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} />
      </Field>

      <Field label="Bio" htmlFor="set-bio" hint={`${bio.length}/${BIO_MAX}`} hintRight>
        <Textarea
          id="set-bio"
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={BIO_MAX}
          rows={3}
          placeholder="A line about you"
          className="resize-none"
        />
      </Field>

      <Field
        label="Email"
        htmlFor="set-email"
        hint="Optional. Only used to email you a password reset link; nobody else sees it."
      >
        <Input
          id="set-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
        />
      </Field>

      <Button type="submit" disabled={!dirty || saving} className="w-full sm:w-auto">
        {saving && <Loader2 className="animate-spin" />}
        Save changes
      </Button>
    </form>
  );
}

/* ------------------------------------------------------------------ privacy */

function PrivacyTab() {
  const user = useAuthStore((s) => s.user);
  const setPrivate = useAuthStore((s) => s.setPrivate);
  const setBlocked = useChatStore((s) => s.setBlocked);
  // Re-fetch when a block changes anywhere (this tab, the info panel, another device).
  const blockSignature = useChatStore((s) => s.conversations.filter((c) => c.blockedByMe).map((c) => c.id).join(","));

  const [blocked, setBlockedList] = useState<User[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [togglingPrivate, setTogglingPrivate] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<User[]>("/users/blocked")
      .then((rows) => !cancelled && setBlockedList(rows))
      .catch((err) => {
        if (!cancelled) {
          setBlockedList([]);
          toast.error(errorMessage(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [blockSignature]);

  if (!user) return null;

  const togglePrivate = async (next: boolean) => {
    setTogglingPrivate(true);
    try {
      await setPrivate(next);
      toast.success(
        next
          ? "Your account is private. New people can send one intro message and you decide whether to accept."
          : "Your account is public. Anyone can message you.",
      );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setTogglingPrivate(false);
    }
  };

  const unblock = async (u: User) => {
    setBusyId(u.id);
    try {
      await setBlocked(u.id, false);
      setBlockedList((list) => list?.filter((x) => x.id !== u.id) ?? null);
      toast.success(`${u.displayName} is unblocked`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Row
        title="Private account"
        description="New people can send one intro message. You accept or decline before they can chat with you."
      >
        <Switch
          checked={!!user.isPrivate}
          onCheckedChange={(v) => void togglePrivate(v)}
          disabled={togglingPrivate}
          aria-label="Private account"
        />
      </Row>

      <section aria-label="Blocked people" className="space-y-2">
        <h3 className="text-sm font-semibold">Blocked people</h3>
        <p className="text-xs text-muted-foreground">
          Blocked people can't message you or find you in search, and they aren't told.
        </p>
        {blocked === null ? (
          <div className="flex justify-center py-6 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : blocked.length === 0 ? (
          <p className="rounded-lg bg-secondary/60 px-3 py-6 text-center text-sm text-muted-foreground">
            You haven't blocked anyone.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {blocked.map((u) => (
              <li key={u.id} className="flex items-center gap-3 px-3 py-2">
                <UserAvatar id={u.id} name={u.displayName} src={u.avatarUrl} className="h-9 w-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{u.displayName}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {u.deleted ? "Deleted account" : `@${u.username}`}
                  </span>
                </span>
                <Button size="sm" variant="outline" disabled={busyId === u.id} onClick={() => void unblock(u)}>
                  {busyId === u.id && <Loader2 className="animate-spin" />}
                  Unblock
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------ notifications */

function NotificationsTab() {
  const desktop = useNotifyStore((s) => s.desktop);
  const sound = useNotifyStore((s) => s.sound);
  const setDesktop = useNotifyStore((s) => s.setDesktop);
  const setSound = useNotifyStore((s) => s.setSound);
  const mutedCount = useNotifyStore((s) => s.muted.length);
  const [permission, setPermission] = useState(notificationPermission());

  const toggleDesktop = async (on: boolean) => {
    const granted = await setDesktop(on);
    setPermission(notificationPermission());
    if (on && !granted) {
      toast.error(
        notificationPermission() === "denied"
          ? "Notifications are blocked for this site. Allow them in your browser's site settings."
          : "Notifications weren't enabled.",
      );
    }
  };

  const active = desktop && permission === "granted";

  return (
    <div className="space-y-6">
      <Row
        title="Desktop notifications"
        description="Show a notification for new messages while Chatter is open in a background tab or window."
      >
        <Switch
          checked={active}
          onCheckedChange={(v) => void toggleDesktop(v)}
          disabled={permission === "unsupported"}
          aria-label="Desktop notifications"
        />
      </Row>
      {permission === "unsupported" && (
        <p className="-mt-3 text-xs text-muted-foreground">This browser doesn't support notifications.</p>
      )}
      {permission === "denied" && (
        <p className="-mt-3 text-xs text-destructive">
          Notifications are blocked for this site. Allow them in your browser's site settings, then turn this on.
        </p>
      )}

      <Row title="Message sound" description="Play a short chime when a new message arrives.">
        <div className="flex items-center gap-2">
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={playPing} aria-label="Play test sound" title="Test sound">
            <Volume2 />
          </Button>
          <Switch checked={sound} onCheckedChange={setSound} aria-label="Message sound" />
        </div>
      </Row>

      <p className="rounded-lg bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
        These settings are saved on this device only. You can mute a single chat from its details panel
        {mutedCount > 0 ? ` (${mutedCount} muted on this device)` : ""}. Notifications arrive while Chatter is open in a
        tab; they can't wake a closed browser.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ account */

function AccountTab({ onDeleted }: { onDeleted: () => void }) {
  const user = useAuthStore((s) => s.user);
  const changePassword = useAuthStore((s) => s.changePassword);
  const deleteAccount = useAuthStore((s) => s.deleteAccount);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [changing, setChanging] = useState(false);

  const [deleting, setDeleting] = useState(false);
  const [deletePw, setDeletePw] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  if (!user) return null;

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < 6) return toast.error("New password must be at least 6 characters");
    if (next !== confirm) return toast.error("The new passwords don't match");
    setChanging(true);
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Password changed. Your other devices were signed out.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setChanging(false);
    }
  };

  const submitDelete = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteBusy(true);
    try {
      await deleteAccount(deletePw);
      onDeleted();
      toast.success("Your account was deleted");
    } catch (err) {
      toast.error(errorMessage(err));
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <form onSubmit={submitPassword} className="space-y-4" noValidate>
        <h3 className="text-sm font-semibold">Change password</h3>
        <Field label="Current password" htmlFor="pw-current">
          <Input id="pw-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        </Field>
        <Field label="New password" htmlFor="pw-new" hint="At least 6 characters.">
          <Input id="pw-new" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="Confirm new password" htmlFor="pw-confirm">
          <Input id="pw-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </Field>
        <Button type="submit" disabled={changing || !current || !next || !confirm}>
          {changing && <Loader2 className="animate-spin" />}
          Update password
        </Button>
      </form>

      <section className="space-y-3 rounded-xl border border-destructive/40 p-4">
        <h3 className="text-sm font-semibold text-destructive">Delete account</h3>
        <p className="text-xs text-muted-foreground">
          This signs you out everywhere and removes your name, photo, bio and email. You leave all your groups. Your old
          messages stay in other people's chats under "Deleted user". This can't be undone.
        </p>
        {!deleting ? (
          <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setDeleting(true)}>
            <Trash2 /> Delete my account…
          </Button>
        ) : (
          <form onSubmit={submitDelete} className="space-y-3" noValidate>
            <Field label="Enter your password to confirm" htmlFor="pw-delete">
              <Input id="pw-delete" type="password" value={deletePw} onChange={(e) => setDeletePw(e.target.value)} autoComplete="current-password" autoFocus />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" variant="destructive" disabled={deleteBusy || !deletePw}>
                {deleteBusy && <Loader2 className="animate-spin" />}
                Permanently delete
              </Button>
              <Button type="button" variant="ghost" disabled={deleteBusy} onClick={() => { setDeleting(false); setDeletePw(""); }}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ helpers */

function Field({
  label,
  htmlFor,
  hint,
  hintRight,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  hintRight?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className={hintRight ? "text-right text-xs text-muted-foreground" : "text-xs text-muted-foreground"}>{hint}</p>}
    </div>
  );
}

function Row({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}
