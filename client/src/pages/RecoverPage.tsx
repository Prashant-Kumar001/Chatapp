import { ArrowLeft, CheckCircle2, Loader2, MailCheck, MessageCircle } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api";

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="flex min-h-full items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex items-center gap-2 text-lg font-semibold text-primary">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <MessageCircle className="h-5 w-5" />
          </span>
          Chatter
        </div>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {children}
        <Link to="/login" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to sign in
        </Link>
      </div>
    </main>
  );
}

function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  );
}

/** Step 1: ask for a reset link. The reply is the same whether or not the account exists. */
export function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/forgot", { identifier: identifier.trim() });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="Forgot your password?" subtitle="Enter your username or email and we'll send you a reset link.">
      {sent ? (
        <div role="status" className="space-y-2 rounded-xl border bg-card p-4">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <MailCheck className="h-4 w-4 text-primary" /> Check your email
          </p>
          <p className="text-sm text-muted-foreground">
            If that account has an email on file, a reset link is on its way. It expires in 30 minutes. Accounts without
            an email address can't be recovered this way.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="identifier">Username or email</Label>
            <Input
              id="identifier"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </div>
          {error && <ErrorText>{error}</ErrorText>}
          <Button type="submit" className="w-full" disabled={busy || !identifier.trim()}>
            {busy && <Loader2 className="animate-spin" />}
            Send reset link
          </Button>
        </form>
      )}
    </Shell>
  );
}

/** Step 2: the emailed link lands here with ?token=… */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 6) return setError("Password must be at least 6 characters");
    if (password !== confirm) return setError("The passwords don't match");
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/reset", { token, password });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <Shell title="Reset link missing" subtitle="Open the link from your email, or request a new one.">
        <Button asChild className="w-full">
          <Link to="/forgot-password">Request a new link</Link>
        </Button>
      </Shell>
    );
  }

  return (
    <Shell title="Choose a new password" subtitle="You'll be signed out on all devices.">
      {done ? (
        <div role="status" className="space-y-3 rounded-xl border bg-card p-4">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Password updated
          </p>
          <Button className="w-full" onClick={() => navigate("/login", { replace: true })}>
            Sign in
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
            <p className="text-xs text-muted-foreground">At least 6 characters.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-password">Confirm password</Label>
            <Input
              id="confirm-password"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              required
            />
          </div>
          {error && <ErrorText>{error}</ErrorText>}
          <Button type="submit" className="w-full" disabled={busy || !password || !confirm}>
            {busy && <Loader2 className="animate-spin" />}
            Update password
          </Button>
          {error?.includes("expired") && (
            <Link to="/forgot-password" className="block text-center text-sm font-medium text-primary hover:underline">
              Request a new link
            </Link>
          )}
        </form>
      )}
    </Shell>
  );
}
