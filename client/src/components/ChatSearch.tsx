import { Loader2, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { messageSummary } from "@/lib/conversation";
import type { Message } from "@/lib/types";
import { formatListTime, formatTime } from "@/lib/utils";

interface Props {
  conversationId: string;
  meId: string;
  nameOf: (id: string) => string;
  onClose: () => void;
  onPick: (messageId: string) => void;
}

/** Highlights the matched part of a result without ever treating text as HTML. */
function Highlighted({ text, query }: { text: string; query: string }) {
  const i = text.toLowerCase().indexOf(query.toLowerCase());
  if (i < 0 || !query) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-primary/20 px-0.5 text-foreground">{text.slice(i, i + query.length)}</mark>
      {text.slice(i + query.length)}
    </>
  );
}

export function ChatSearch({ conversationId, meId, nameOf, onClose, onPick }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Message[] | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const q = query.trim();

  useEffect(() => inputRef.current?.focus(), []);

  // Debounced; `cancelled` drops responses that arrive out of order.
  useEffect(() => {
    if (q.length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const found = await api.get<Message[]>(`/conversations/${conversationId}/search?q=${encodeURIComponent(q)}`);
        if (!cancelled) setResults(found);
      } catch (err) {
        if (!cancelled) toast.error(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, conversationId]);

  return (
    <div className="relative z-30 border-b bg-card animate-in fade-in slide-in-from-top-1">
      <div className="flex items-center gap-2 px-3 py-2">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
          placeholder="Search in this conversation"
          aria-label="Search in this conversation"
          className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClose} aria-label="Close search">
          <X />
        </Button>
      </div>

      {results !== null && (
        <div
          className="thin-scroll absolute inset-x-0 top-full max-h-[55vh] overflow-y-auto border-b bg-card shadow-lg"
          role="listbox"
          aria-label="Search results"
        >
          {results.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">No messages match “{q}”.</p>
          ) : (
            results.map((m) => (
              <button
                key={m.id}
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => onPick(m.id)}
                className="block w-full border-b px-4 py-2.5 text-left last:border-b-0 hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-xs font-semibold">{m.sender === meId ? "You" : nameOf(m.sender)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatListTime(m.createdAt)} · {formatTime(m.createdAt)}
                  </span>
                </span>
                <span className="mt-0.5 line-clamp-2 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  <Highlighted text={messageSummary(m)} query={q} />
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
