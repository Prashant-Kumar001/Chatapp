import { Image as ImageIcon, Paperclip, Pin, PinOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PinPreview } from "@/lib/types";

interface Props {
  pins: PinPreview[];
  onJump: (messageId: string) => void;
  onUnpin: (messageId: string) => void;
}

/** Up to three pinned messages under the chat header. Clicking jumps to the message and moves on to the next pin. */
export function PinnedBar({ pins, onJump, onUnpin }: Props) {
  const [index, setIndex] = useState(0);

  // Newest pin first; keep the index valid when pins are removed.
  const sorted = [...pins].sort((a, b) => b.pinnedAt.localeCompare(a.pinnedAt));
  useEffect(() => {
    if (index >= sorted.length) setIndex(0);
  }, [index, sorted.length]);

  if (sorted.length === 0) return null;
  const pin = sorted[Math.min(index, sorted.length - 1)]!;
  const label =
    pin.content ||
    (pin.attachmentKind === "image"
      ? "Photo"
      : pin.attachmentKind === "audio"
        ? "Voice message"
        : "Attachment");

  return (
    <div
      className="flex items-center gap-2 border-b bg-card/80 px-3 py-1.5"
      role="region"
      aria-label="Pinned messages"
    >
      <button
        type="button"
        onClick={() => {
          onJump(pin.messageId);
          setIndex((i) => (i + 1) % sorted.length);
        }}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Pin className="h-4 w-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-primary">
            Pinned message
            {sorted.length > 1
              ? ` · ${Math.min(index, sorted.length - 1) + 1} of ${sorted.length}`
              : ""}
          </span>
          <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
            {!pin.content &&
              (pin.attachmentKind === "image" ? (
                <ImageIcon className="h-3 w-3" />
              ) : (
                <Paperclip className="h-3 w-3" />
              ))}
            <span className="truncate">
              {pin.senderName && (
                <span className="font-medium text-foreground/80">
                  {pin.senderName.split(" ")[0]}:{" "}
                </span>
              )}
              {label}
            </span>
          </span>
        </span>
      </button>
      <Button
        size="icon"
        variant="ghost"
        className="h-8 w-8 shrink-0"
        onClick={() => onUnpin(pin.messageId)}
        aria-label="Unpin message"
        title="Unpin"
      >
        <PinOff className="h-4 w-4" />
      </Button>
    </div>
  );
}
