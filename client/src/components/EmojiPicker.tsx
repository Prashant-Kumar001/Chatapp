import { useState } from "react";
import { EMOJI_CATEGORIES } from "@/lib/emoji";
import { cn } from "@/lib/utils";

export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const [active, setActive] = useState(EMOJI_CATEGORIES[0]!.id);
  const category = EMOJI_CATEGORIES.find((c) => c.id === active) ?? EMOJI_CATEGORIES[0]!;

  return (
    <div className="w-72" role="group" aria-label="Emoji picker">
      <div className="mb-2 flex items-center gap-0.5 border-b pb-2" role="tablist">
        {EMOJI_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={c.id === active}
            aria-label={c.label}
            title={c.label}
            onClick={() => setActive(c.id)}
            className={cn(
              "flex h-8 flex-1 items-center justify-center rounded-md text-lg transition-colors hover:bg-accent",
              c.id === active && "bg-accent",
            )}
          >
            {c.icon}
          </button>
        ))}
      </div>
      <p className="px-1 pb-1 text-xs font-medium text-muted-foreground">{category.label}</p>
      <div className="thin-scroll grid max-h-44 grid-cols-8 gap-0.5 overflow-y-auto pr-1">
        {category.emojis.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => onPick(e)}
            aria-label={e}
            className="flex h-8 w-8 items-center justify-center rounded-md text-xl transition-transform hover:scale-110 hover:bg-accent"
          >
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}
