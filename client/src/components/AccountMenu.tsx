import { Flag, LogOut, Moon, Settings, Star, Sun } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { SettingsDialog } from "@/components/SettingsDialog";
import { StarredDialog } from "@/components/StarredDialog";
import { UserAvatar } from "@/components/UserAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuthStore } from "@/store/auth";
import { useThemeStore } from "@/store/theme";

export function AccountMenu({
  side = "bottom",
}: {
  side?: "bottom" | "right" | "top";
}) {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { theme, toggle } = useThemeStore();
  const navigate = useNavigate();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [starredOpen, setStarredOpen] = useState(false);
  if (!user) return null;

  return (
    <>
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
              src={user.avatarUrl}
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
          <DropdownMenuItem onSelect={() => setStarredOpen(true)}>
            <Star /> Starred messages
          </DropdownMenuItem>
          {user.isSiteAdmin && (
            <DropdownMenuItem onSelect={() => navigate("/admin/reports")}>
              <Flag /> User reports
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
            <Settings /> Settings
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={toggle}>
            {theme === "dark" ? <Sun /> : <Moon />}
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </DropdownMenuItem>
          <DropdownMenuItem destructive onSelect={logout}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <StarredDialog open={starredOpen} onOpenChange={setStarredOpen} />
    </>
  );
}
