import { toast } from "sonner";
import { errorMessage } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { useChatStore } from "@/store/chat";

export const MAX_PINNED_CHATS = 3;

/** My pinned / archived state for one chat, plus toggles that report success or the server's reason. */
export function useChatPrefs(conversationId: string) {
  const pinned = useAuthStore((s) => !!s.user?.pinnedChats?.includes(conversationId));
  const archived = useAuthStore((s) => !!s.user?.archivedChats?.includes(conversationId));
  const setChatPref = useChatStore((s) => s.setChatPref);

  const run = (change: "pin" | "unpin" | "archive" | "unarchive", done: string) =>
    setChatPref(conversationId, change).then(
      () => void toast.success(done),
      (err) => void toast.error(errorMessage(err)),
    );

  return {
    pinned,
    archived,
    togglePin: () => run(pinned ? "unpin" : "pin", pinned ? "Chat unpinned" : "Chat pinned to the top"),
    toggleArchive: () => run(archived ? "unarchive" : "archive", archived ? "Chat unarchived" : "Chat archived"),
  };
}
