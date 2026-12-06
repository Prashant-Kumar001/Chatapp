import { MessageCircle, Moon, SquarePen, Sun } from "lucide-react";
import { AccountMenu } from "@/components/AccountMenu";
import { cn } from "@/lib/utils";
import { useChatStore } from "@/store/chat";
import { useThemeStore } from "@/store/theme";

function RailButton({
  label,
  active,
  badge,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  badge?: number;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      title={label}
      className={cn(
        "relative flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:h-5 [&_svg]:w-5",
        active && "bg-accent text-accent-foreground",
      )}
    >
      {children}
      {!!badge && badge > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground ring-2 ring-card">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

/** Slim vertical navigation on tablet/desktop; on phones these actions live in the sidebar header. */
export function Rail({ onNewChat }: { onNewChat: () => void }) {
  const totalUnread = useChatStore((s) => s.conversations.reduce((n, c) => n + c.unreadCount, 0));
  const { theme, toggle } = useThemeStore();

  return (
    <nav
      aria-label="Primary"
      className="hidden w-[68px] shrink-0 flex-col items-center justify-between border-r bg-card py-4 md:flex"
    >
      <div className="flex flex-col items-center gap-2">
        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/30">
          <MessageCircle className="h-5 w-5" />
        </span>
        <RailButton label="Chats" active badge={totalUnread}>
          <MessageCircle />
        </RailButton>
        <RailButton label="New chat" onClick={onNewChat}>
          <SquarePen />
        </RailButton>
      </div>
      <div className="flex flex-col items-center gap-3">
        <RailButton label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} onClick={toggle}>
          {theme === "dark" ? <Sun /> : <Moon />}
        </RailButton>
        <AccountMenu side="right" />
      </div>
    </nav>
  );
}
