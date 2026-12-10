import { Loader2, MessageCircle, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { useChatStore } from "@/store/chat";

interface Preview {
  conversationId?: string;
  name: string;
  description: string;
  avatarUrl?: string;
  memberCount: number;
  alreadyMember: boolean;
  full: boolean;
}

/** Landing page for /join/:code. Only reachable when signed in (App redirects guests to login and back). */
export function JoinPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const joinByInvite = useChatStore((s) => s.joinByInvite);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<Preview>(`/conversations/invite/${encodeURIComponent(code)}`)
      .then((p) => !cancelled && setPreview(p))
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [code]);

  const join = async () => {
    setJoining(true);
    setError(null);
    try {
      const id = await joinByInvite(code);
      navigate(`/c/${id}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setJoining(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border bg-card p-6 text-center shadow-sm">
        <div className="flex items-center justify-center gap-2 text-sm font-semibold text-primary">
          <MessageCircle className="h-4 w-4" /> Chatter
        </div>

        {!preview && !error && (
          <div
            className="flex justify-center py-8 text-muted-foreground"
            role="status"
          >
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="sr-only">Loading invite</span>
          </div>
        )}

        {!preview && error && (
          <div className="space-y-4 py-2">
            <h1 className="text-lg font-semibold">Invite link not available</h1>
            <p className="text-sm text-muted-foreground" role="alert">
              {error}
            </p>
            <Button asChild variant="outline">
              <Link to="/">Back to chats</Link>
            </Button>
          </div>
        )}

        {preview && (
          <>
            <div className="flex flex-col items-center gap-2">
              <UserAvatar
                id={code}
                name={preview.name}
                group
                src={preview.avatarUrl}
                className="h-20 w-20 text-2xl"
              />
              <p className="text-xs text-muted-foreground">
                You've been invited to join
              </p>
              <h1 className="text-xl font-semibold leading-tight [overflow-wrap:anywhere]">
                {preview.name}
              </h1>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Users className="h-3.5 w-3.5" /> {preview.memberCount}{" "}
                {preview.memberCount === 1 ? "member" : "members"}
              </p>
              {preview.description && (
                <p className="whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {preview.description}
                </p>
              )}
            </div>
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            {preview.alreadyMember ? (
              <Button
                className="w-full"
                onClick={() =>
                  navigate(`/c/${preview.conversationId}`, { replace: true })
                }
              >
                You're already in — open chat
              </Button>
            ) : preview.full ? (
              <p className="text-sm text-muted-foreground">
                This group is full.
              </p>
            ) : (
              <Button
                className="w-full"
                onClick={() => void join()}
                disabled={joining}
              >
                {joining && <Loader2 className="animate-spin" />} Join group
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
