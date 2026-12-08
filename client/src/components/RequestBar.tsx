import { Check, Clock, Lock, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api";
import { INTRO_MAX_CHARS, otherUser } from "@/lib/conversation";
import type { Conversation } from "@/lib/types";
import { useChatStore } from "@/store/chat";

/**
 * Replaces the composer while a 1:1 chat with a private account is not accepted yet.
 * - receiver: Accept / Decline
 * - sender after their one intro message: "waiting"
 * - sender after a decline: "not accepted"
 */
export function RequestBar({
  conv,
  meId,
}: {
  conv: Conversation;
  meId: string;
}) {
  const answerRequest = useChatStore((s) => s.answerRequest);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const other = otherUser(conv, meId);
  const name = other?.displayName ?? "They";

  const answer = async (action: "accept" | "decline") => {
    setBusy(action);
    try {
      await answerRequest(conv.id, action);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      // The same bar stays on screen after a decline (it turns into "You declined" + Accept), so unlock it.
      setBusy(null);
    }
  };

  if (conv.status === "declined") {
    // Only the person who sent the request is told it wasn't accepted.
    if (conv.requester === meId) {
      return (
        <Bar icon={<X className="h-4 w-4" />} tone="muted">
          <strong className="font-semibold">{name}</strong> didn't accept your
          request, so you can't send more messages.
        </Bar>
      );
    }
    // I declined it earlier; I can change my mind.
    return (
      <div
        className="flex flex-col gap-3 border-t bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        role="status"
      >
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <X className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            You declined{" "}
            <strong className="font-semibold text-foreground">{name}</strong>'s
            request.
          </span>
        </p>
        <Button disabled={busy !== null} onClick={() => void answer("accept")}>
          <Check /> Accept
        </Button>
      </div>
    );
  }

  if (conv.requester === meId) {
    return (
      <Bar icon={<Clock className="h-4 w-4" />} tone="muted">
        Request sent. You can keep chatting once{" "}
        <strong className="font-semibold">{name}</strong> accepts.
      </Bar>
    );
  }

  return (
    <div
      className="border-t bg-card px-4 py-3"
      role="region"
      aria-label="Message request"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong className="font-semibold text-foreground">{name}</strong>{" "}
            wants to chat with you. They can't send anything else until you
            accept, and they won't see that you've read this.
          </span>
        </p>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() => void answer("decline")}
          >
            <X /> Decline
          </Button>
          <Button
            disabled={busy !== null}
            onClick={() => void answer("accept")}
          >
            <Check /> Accept
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Shown above the composer while the sender still has their one intro message to use. */
export function IntroHint({ name }: { name: string }) {
  return (
    <Bar icon={<Lock className="h-4 w-4" />} tone="hint">
      <strong className="font-semibold">{name}</strong> has a private account.
      Send one short intro (up to {INTRO_MAX_CHARS} characters, text only); they
      can reply once they accept.
    </Bar>
  );
}

function Bar({
  icon,
  tone,
  children,
}: {
  icon: React.ReactNode;
  tone: "muted" | "hint";
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className={
        tone === "hint"
          ? "flex items-start gap-2 border-t bg-accent/60 px-4 py-2 text-xs text-accent-foreground"
          : "flex items-start gap-2 border-t bg-card px-4 py-3 text-sm text-muted-foreground"
      }
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span>{children}</span>
    </div>
  );
}
