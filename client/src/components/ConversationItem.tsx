import { Link } from "react-router-dom";
import { UserAvatar } from "@/components/UserAvatar";
import { BellOff, Lock } from "lucide-react";
import {
  conversationTitle,
  isIncomingRequest,
  otherUser,
  previewText,
} from "@/lib/conversation";
import type { Conversation } from "@/lib/types";
import { cn, formatListTime } from "@/lib/utils";
import { useChatStore } from "@/store/chat";
import { useNotifyStore } from "@/store/notify";

export function ConversationItem({
  conversation,
  meId,
  active,
}: {
  conversation: Conversation;
  meId: string;
  active: boolean;
}) {
  const other = conversation.isGroup
    ? undefined
    : otherUser(conversation, meId);
  const isOnline = useChatStore((s) => (other ? !!s.online[other.id] : false));
  const typing = useChatStore((s) => s.typing[conversation.id]);
  const muted = useNotifyStore((s) => s.muted.includes(conversation.id));

  const title = conversationTitle(conversation, meId);
  const unread = conversation.unreadCount;
  const isTyping = !!typing && typing.length > 0;
  const incoming = isIncomingRequest(conversation, meId);
  const outgoingPending =
    !conversation.isGroup && conversation.status === "pending" && !incoming;
  const declined = conversation.status === "declined";

  return (
    <Link
      to={`/c/${conversation.id}`}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active &&
          "bg-accent before:absolute before:bottom-3 before:left-0 before:top-3 before:w-1 before:rounded-full before:bg-primary",
      )}
    >
      <UserAvatar
        id={other?.id ?? conversation.id}
        name={title}
        group={conversation.isGroup}
        online={isOnline}
        src={conversation.isGroup ? conversation.avatarUrl : other?.avatarUrl}
        className="h-12 w-12"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={cn(
              "flex min-w-0 items-center gap-1 text-sm",
              unread > 0 ? "font-semibold" : "font-medium",
            )}
          >
            <span className="truncate">{title}</span>
            {other?.isPrivate && (
              <Lock
                className="h-3 w-3 shrink-0 text-muted-foreground"
                aria-label="Private account"
              />
            )}
            {muted && (
              <BellOff
                className="h-3 w-3 shrink-0 text-muted-foreground"
                aria-label="Muted"
              />
            )}
          </span>
          <span
            className={cn(
              "shrink-0 text-xs",
              unread > 0 ? "font-medium text-primary" : "text-muted-foreground",
            )}
          >
            {formatListTime(
              conversation.lastMessage?.createdAt ?? conversation.updatedAt,
            )}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "truncate text-sm",
              isTyping
                ? "font-medium text-primary"
                : unread > 0
                  ? "text-foreground"
                  : "text-muted-foreground",
            )}
          >
            {isTyping
              ? "typing…"
              : conversation.blockedByMe
                ? "You blocked this person"
                : declined
                  ? incoming
                    ? "You declined · tap to review"
                    : "Request not accepted"
                  : outgoingPending
                    ? `Request sent · ${previewText(conversation, meId)}`
                    : previewText(conversation, meId)}
          </span>
          {unread > 0 && !declined && (
            <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
