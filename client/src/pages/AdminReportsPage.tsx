import { ArrowLeft, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";
import { REPORT_REASONS } from "@/components/ReportDialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage } from "@/lib/api";
import { formatListTime } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";

type Status = "open" | "actioned" | "dismissed";
interface Person {
  id: string;
  username: string;
  displayName: string;
}
interface Report {
  id: string;
  reporter?: Person;
  target?: Person & { totalReports: number };
  reason: string;
  details?: string;
  messageText: string | null;
  status: Status;
  createdAt: string;
}

/** Moderator queue. The server only answers for usernames listed in ADMIN_USERNAMES. */
export function AdminReportsPage() {
  const isSiteAdmin = useAuthStore((s) => s.user?.isSiteAdmin);
  const [status, setStatus] = useState<Status>("open");
  const [items, setItems] = useState<Report[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setItems(null);
    setError(null);
    try {
      setItems((await api.get<{ items: Report[] }>(`/reports?status=${status}`)).items);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [status]);

  useEffect(() => {
    if (isSiteAdmin) void load();
  }, [isSiteAdmin, load]);

  if (!isSiteAdmin) return <Navigate to="/" replace />;

  const resolve = async (r: Report, next: "actioned" | "dismissed") => {
    try {
      await api.patch(`/reports/${r.id}`, { status: next });
      setItems((list) => list?.filter((x) => x.id !== r.id) ?? null);
      toast.success(next === "actioned" ? "Marked as actioned" : "Dismissed");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const reasonLabel = (v: string) => REPORT_REASONS.find((r) => r.value === v)?.label ?? v;

  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col gap-4 p-4">
      <header className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon" aria-label="Back to chats">
          <Link to="/">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="text-xl font-semibold">User reports</h1>
      </header>

      <Tabs value={status} onValueChange={(v) => setStatus(v as Status)}>
        <TabsList>
          <TabsTrigger value="open">Open</TabsTrigger>
          <TabsTrigger value="actioned">Actioned</TabsTrigger>
          <TabsTrigger value="dismissed">Dismissed</TabsTrigger>
        </TabsList>
      </Tabs>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {!items && !error && (
        <div className="flex justify-center py-10 text-muted-foreground" role="status">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="sr-only">Loading reports</span>
        </div>
      )}
      {items?.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No {status} reports.</p>}

      <ul className="space-y-3">
        {items?.map((r) => (
          <li key={r.id} className="space-y-2 rounded-xl border bg-card p-4" data-testid="report-item">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="text-sm">
                <span className="font-semibold">{r.target?.displayName ?? "Deleted user"}</span>{" "}
                <span className="text-muted-foreground">@{r.target?.username ?? "—"}</span>
              </p>
              <span className="text-xs text-muted-foreground">{formatListTime(r.createdAt)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {reasonLabel(r.reason)} · reported by {r.reporter ? `@${r.reporter.username}` : "a deleted user"}
              {r.target && r.target.totalReports > 1 ? ` · ${r.target.totalReports} reports in total` : ""}
            </p>
            {r.messageText && (
              <blockquote className="whitespace-pre-wrap rounded-lg bg-secondary/60 px-3 py-2 text-sm [overflow-wrap:anywhere]">
                {r.messageText}
              </blockquote>
            )}
            {r.details && <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">“{r.details}”</p>}
            {r.status === "open" && (
              <div className="flex justify-end gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={() => void resolve(r, "dismissed")}>
                  Dismiss
                </Button>
                <Button size="sm" onClick={() => void resolve(r, "actioned")}>
                  Mark actioned
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
