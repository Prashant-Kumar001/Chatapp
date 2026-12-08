import { Ban, Loader2, UserX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api";
import type { User } from "@/lib/types";
import { useChatStore } from "@/store/chat";

/** Replaces the composer in a 1:1 chat when I blocked the other person, or their account no longer exists. */
export function BlockedBar({ other, deleted }: { other?: User; deleted?: boolean }) {
  const setBlocked = useChatStore((s) => s.setBlocked);
  const [busy, setBusy] = useState(false);

  if (deleted) {
    return (
      <div className="flex items-center justify-center gap-2 border-t bg-card px-4 py-4 text-sm text-muted-foreground">
        <UserX className="h-4 w-4 shrink-0" /> This account was deleted. You can't send messages in this chat.
      </div>
    );
  }

  const name = other?.displayName ?? "this person";
  const unblock = async () => {
    if (!other) return;
    setBusy(true);
    try {
      await setBlocked(other.id, false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t bg-card px-4 py-3">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Ban className="h-4 w-4 shrink-0" />
        <span>
          You blocked <strong className="font-semibold text-foreground">{name}</strong>.
        </span>
      </p>
      <Button size="sm" variant="outline" onClick={unblock} disabled={busy}>
        {busy && <Loader2 className="animate-spin" />}
        Unblock
      </Button>
    </div>
  );
}
