import {
  Loader2,
  MessageCircle,
  Moon,
  ShieldCheck,
  Sun,
  Zap,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errorMessage } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { useThemeStore } from "@/store/theme";

type Mode = "login" | "register";

export function AuthPage() {
  const { login, register } = useAuthStore();
  const { theme, toggle } = useThemeStore();

  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await login(username, password);
      else await register(username, displayName, password, email.trim());
      // On success the route guard swaps this page for the chat.
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-800 p-12 text-white lg:flex">
        <div className="flex items-center gap-2 text-lg font-semibold">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
            <MessageCircle className="h-5 w-5" />
          </span>
          Chatter
        </div>

        <div className="relative z-10 max-w-md space-y-8">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">
            Conversations that keep up with you.
          </h2>

          {/* A static preview of what the app feels like */}
          <div
            className="space-y-2 rounded-3xl bg-white/10 p-5 shadow-2xl ring-1 ring-white/20 backdrop-blur"
            aria-hidden
          >
            <div className="flex items-center gap-2 pb-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400/90 text-xs font-bold text-emerald-950">
                MK
              </span>
              <div className="leading-tight">
                <p className="text-sm font-semibold">Maya Kim</p>
                <p className="text-xs text-indigo-200">typing…</p>
              </div>
            </div>
            <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-white px-3 py-2 text-sm text-slate-800">
              Did the new designs go out? 🎨
            </div>
            <div className="relative ml-auto max-w-[80%] rounded-2xl rounded-tr-md bg-white/20 px-3 py-2 text-sm">
              <p className="mb-1 rounded-md border-l-2 border-white/70 bg-white/10 px-2 py-0.5 text-xs text-indigo-100">
                Did the new designs go out?
              </p>
              Shipping them now!
              <span className="absolute -bottom-3 right-3 rounded-full bg-white px-1.5 py-0.5 text-xs shadow">
                🔥 2
              </span>
            </div>
          </div>

          <ul className="space-y-3 pt-2 text-indigo-100">
            <li className="flex items-start gap-3">
              <Zap className="mt-0.5 h-5 w-5 shrink-0" />
              Real-time messages, replies, reactions and read receipts.
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
              Private chats and groups, with photos and files.
            </li>
          </ul>
        </div>

        <p className="relative z-10 text-sm text-indigo-200">
          Built with MongoDB, Express, React, Node and shadcn/ui.
        </p>
        <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-violet-400/20 blur-3xl" />
      </aside>

      <main className="relative flex items-center justify-center px-6 py-12">
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-4 top-4"
          onClick={toggle}
          aria-label={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
        >
          {theme === "dark" ? <Sun /> : <Moon />}
        </Button>

        <div className="w-full max-w-sm space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mode === "login"
                ? "Sign in to pick up where you left off."
                : "It takes less than a minute."}
            </p>
          </div>

          <Tabs value={mode} onValueChange={(v) => switchMode(v as Mode)}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="login">Sign in</TabsTrigger>
              <TabsTrigger value="register">Sign up</TabsTrigger>
            </TabsList>
          </Tabs>

          <form onSubmit={submit} className="space-y-4" noValidate>
            {mode === "register" && (
              <div className="space-y-2">
                <Label htmlFor="displayName">Display name</Label>
                <Input
                  id="displayName"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ada Lovelace"
                  maxLength={40}
                  autoComplete="name"
                  required
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ada_l"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
              {mode === "register" && (
                <p className="text-xs text-muted-foreground">
                  3–24 characters: letters, numbers or underscores.
                </p>
              )}
            </div>
            {mode === "register" && (
              <div className="space-y-2">
                <Label htmlFor="email">
                  Email{" "}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                />
                <p className="text-xs text-muted-foreground">
                  Lets you reset your password if you forget it.
                </p>
              </div>
            )}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                {mode === "login" && (
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Forgot password?
                  </Link>
                )}
              </div>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
              />
              {mode === "register" && (
                <p className="text-xs text-muted-foreground">
                  At least 6 characters.
                </p>
              )}
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {mode === "login" ? "Sign in" : "Create account"}
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}
