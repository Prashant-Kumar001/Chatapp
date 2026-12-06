import { Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { EmojiPicker } from "@/components/EmojiPicker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { QUICK_REACTIONS } from "@/lib/emoji";

/** Six one-tap reactions, with a "+" that opens the full emoji picker. */
export function ReactionPopover({
  children,
  onPick,
  side = "top",
}: {
  children: ReactNode;
  onPick: (emoji: string) => void;
  side?: "top" | "bottom";
}) {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);

  const pick = (emoji: string) => {
    setOpen(false);
    onPick(emoji);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setFull(false);
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent side={side} className={full ? "p-3" : "rounded-full p-1.5"}>
        {full ? (
          <EmojiPicker onPick={pick} />
        ) : (
          <div className="flex items-center gap-0.5">
            {QUICK_REACTIONS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => pick(e)}
                aria-label={`React with ${e}`}
                className="flex h-9 w-9 items-center justify-center rounded-full text-xl transition-transform hover:scale-125 hover:bg-accent"
              >
                {e}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setFull(true)}
              aria-label="More reactions"
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
