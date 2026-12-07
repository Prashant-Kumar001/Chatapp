import { Lock, LockOpen, LogOut, Moon, Sun } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/UserAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { errorMessage } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { useThemeStore } from "@/store/theme";

export function AccountMenu({
  side = "bottom",
}: {
  side?: "bottom" | "right" | "top";
}) {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const setPrivate = useAuthStore((s) => s.setPrivate);
  const { theme, toggle } = useThemeStore();
  if (!user) return null;

  const togglePrivate = async () => {
    const next = !user.isPrivate;
    try {
      await setPrivate(next);
      toast.success(
        next
          ? "Your account is private. New people can send one intro message and you decide whether to accept."
          : "Your account is public. Anyone can message you.",
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account menu"
          className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UserAvatar
            id={user.id}
            name={user.displayName}
            className="h-9 w-9"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={side} className="w-56">
        <DropdownMenuLabel>
          <span className="block truncate">{user.displayName}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">
            @{user.username}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={toggle}>
          {theme === "dark" ? <Sun /> : <Moon />}
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void togglePrivate()}>
          {user.isPrivate ? <Lock /> : <LockOpen />}
          <span className="flex-1">Private account</span>
          <span
            className={
              user.isPrivate
                ? "text-xs font-semibold text-primary"
                : "text-xs font-medium text-muted-foreground"
            }
          >
            {user.isPrivate ? "On" : "Off"}
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem destructive onSelect={logout}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
