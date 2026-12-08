import {
  Ban,
  Check,
  CheckCheck,
  Copy,
  Download,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { memo } from "react";
import { toast } from "sonner";
import { ReactionPopover } from "@/components/ReactionPopover";
import { UserAvatar } from "@/components/UserAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { QUICK_REACTIONS } from "@/lib/emoji";
import { fileExtension, formatBytes } from "@/lib/format";
import type { Attachment, Message, ReplyRef } from "@/lib/types";
import { downloadUrl, previewUrl } from "@/lib/upload";
import { cn, formatTime } from "@/lib/utils";

interface Props {
  message: Message;
  mine: boolean;
  isGroup: boolean;
  meId: string;
  /** Whether every participant has read this message (own messages only). */
  readByAll: boolean;
  /** First/last bubble of a run from the same sender: controls name label, avatar and corner shapes. */
  startsCluster: boolean;
  endsCluster: boolean;
  /** Arrived just now: gets a small entrance animation. */
  fresh: boolean;
  highlighted: boolean;
  /** Pinned in this chat (shows a small pin and flips the menu entry to Unpin). */
  pinned: boolean;
  /** Sender's profile photo, for the avatar next to group messages. */
  avatarUrl?: string;
  nameOf: (userId: string) => string;
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onDelete: (m: Message) => void;
  onReact: (m: Message, emoji: string) => void;
  onJump: (messageId: string) => void;
  onPin: (m: Message, pinned: boolean) => void;
  onOpenImage: (a: Attachment) => void;
}

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

/** Plain text with http(s) links made clickable. Nothing is ever injected as HTML. */
function Linkified({ text, mine }: { text: string; mine: boolean }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className={cn("break-all underline underline-offset-2", mine ? "text-white" : "text-primary")}
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

function AttachmentView({
  attachment,
  mine,
  onOpenImage,
}: {
  attachment: Attachment;
  mine: boolean;
  onOpenImage: (a: Attachment) => void;
}) {
  if (attachment.kind === "image") {
    return (
      <button
        type="button"
        onClick={() => onOpenImage(attachment)}
        aria-label={`Open image ${attachment.name}`}
        className="block overflow-hidden rounded-xl bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <img
          src={previewUrl(attachment.url, 720)}
          alt={attachment.name}
          loading="lazy"
          className="max-h-72 min-h-24 min-w-32 max-w-full object-cover"
        />
      </button>
    );
  }
  return (
    <a
      href={downloadUrl(attachment)}
      download={attachment.name}
      className={cn(
        "flex min-w-44 items-center gap-3 rounded-xl p-2 transition-colors",
        mine ? "bg-white/15 hover:bg-white/25" : "bg-secondary hover:bg-accent",
      )}
    >
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold tracking-wide",
          mine ? "bg-white/20" : "bg-primary/10 text-primary",
        )}
      >
        {fileExtension(attachment.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block max-w-48 truncate text-sm font-medium">{attachment.name}</span>
        <span className="block text-xs opacity-75">{formatBytes(attachment.size)}</span>
      </span>
      <Download className="h-4 w-4 shrink-0 opacity-75" />
    </a>
  );
}

function QuotedReply({
  reply,
  mine,
  meId,
  onJump,
}: {
  reply: ReplyRef;
  mine: boolean;
  meId: string;
  onJump: (id: string) => void;
}) {
  const who = reply.sender === meId ? "You" : (reply.senderName ?? "Someone");
  const text = reply.deleted
    ? "Message deleted"
    : reply.content || (reply.attachmentKind === "image" ? "📷 Photo" : "📎 Attachment");
  return (
    <button
      type="button"
      disabled={reply.deleted}
      onClick={() => onJump(reply.id)}
      className={cn(
        "mb-1.5 block w-full min-w-40 rounded-lg border-l-4 px-2.5 py-1.5 text-left transition-colors",
        mine ? "border-white/70 bg-white/15 hover:bg-white/25" : "border-primary bg-primary/5 hover:bg-primary/10",
        reply.deleted && "cursor-default italic opacity-70",
      )}
    >
      <span className={cn("block truncate text-xs font-semibold", mine ? "text-white" : "text-primary")}>{who}</span>
      <span className="line-clamp-2 text-xs opacity-85 [overflow-wrap:anywhere]">{text}</span>
    </button>
  );
}

function MessageBubbleImpl({
  message,
  mine,
  isGroup,
  meId,
  readByAll,
  startsCluster,
  endsCluster,
  fresh,
  highlighted,
  pinned,
  avatarUrl,
  nameOf,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onJump,
  onPin,
  onOpenImage,
}: Props) {
  if (message.system) {
    return (
      <div id={`msg-${message.id}`} className="my-3 flex justify-center">
        <span className="max-w-[90%] rounded-full bg-background/80 px-3 py-1 text-center text-xs text-muted-foreground shadow-sm ring-1 ring-border">
          <span className="font-medium text-foreground/80">{mine ? "You" : (message.senderName ?? "Someone")}</span>{" "}
          {message.content}
        </span>
      </div>
    );
  }

  const hasImage = message.attachment?.kind === "image";
  const showName = isGroup && !mine && startsCluster;
  const fullTime = new Date(message.createdAt).toLocaleString();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Couldn't copy that");
    }
  };

  return (
    <div
      id={`msg-${message.id}`}
      className={cn(
        "group flex items-end gap-2",
        mine ? "flex-row-reverse" : "flex-row",
        startsCluster ? "mt-3" : "mt-0.5",
        fresh && "animate-in fade-in slide-in-from-bottom-1 duration-200",
      )}
    >
      {isGroup && !mine && (
        <div className="w-7 shrink-0">
          {endsCluster && <UserAvatar id={message.sender} name={nameOf(message.sender)} src={avatarUrl} className="h-7 w-7 text-[10px]" />}
        </div>
      )}

      <div className={cn("flex max-w-[78%] flex-col sm:max-w-[68%]", mine ? "items-end" : "items-start")}>
        {showName && (
          <span className="mb-0.5 px-1 text-xs font-medium text-muted-foreground">{nameOf(message.sender)}</span>
        )}

        <div
          className={cn(
            "rounded-2xl text-sm shadow-sm",
            hasImage ? "p-1.5" : "px-3 py-2",
            mine ? "bubble-mine" : "border bg-card text-card-foreground",
            mine ? (!startsCluster && "rounded-tr-md") : !startsCluster && "rounded-tl-md",
            mine ? (!endsCluster && "rounded-br-md") : !endsCluster && "rounded-bl-md",
            message.deleted && "border bg-transparent italic text-muted-foreground shadow-none",
            message.deleted && mine && "bg-none text-muted-foreground",
            highlighted && "message-flash",
          )}
        >
          {message.deleted ? (
            <span className="flex items-center gap-1.5">
              <Ban className="h-3.5 w-3.5" />
              {mine ? "You deleted this message" : "This message was deleted"}
            </span>
          ) : (
            <>
              {message.replyTo && <QuotedReply reply={message.replyTo} mine={mine} meId={meId} onJump={onJump} />}
              {message.attachment && (
                <AttachmentView attachment={message.attachment} mine={mine} onOpenImage={onOpenImage} />
              )}
              {message.content && (
                <p
                  className={cn(
                    "whitespace-pre-wrap [overflow-wrap:anywhere]",
                    message.attachment && "mt-1.5",
                    hasImage && "px-1.5",
                  )}
                >
                  <Linkified text={message.content} mine={mine} />
                </p>
              )}
            </>
          )}
          <span
            title={fullTime}
            className={cn(
              "mt-1 flex items-center justify-end gap-1 text-[11px] leading-none",
              hasImage && "px-1.5 pb-0.5",
              mine && !message.deleted ? "text-white/80" : "text-muted-foreground",
            )}
          >
            {pinned && <Pin className="h-3 w-3" aria-label="Pinned" />}
            {message.edited && !message.deleted && <span>edited</span>}
            {formatTime(message.createdAt)}
            {mine &&
              !message.deleted &&
              (readByAll ? (
                <CheckCheck className="h-3.5 w-3.5" aria-label="Read" />
              ) : (
                <Check className="h-3.5 w-3.5" aria-label="Sent" />
              ))}
          </span>
        </div>

        {message.reactions.length > 0 && (
          <div className={cn("relative z-10 -mt-1.5 flex flex-wrap gap-1 px-1", mine && "justify-end")}>
            {message.reactions.map((r) => {
              const reacted = r.users.includes(meId);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  aria-pressed={reacted}
                  aria-label={`${r.emoji} ${r.users.length}`}
                  title={r.users.map((u) => (u === meId ? "You" : nameOf(u))).join(", ")}
                  onClick={() => onReact(message, r.emoji)}
                  className={cn(
                    "flex items-center gap-1 rounded-full border bg-card px-1.5 py-0.5 text-xs shadow-sm transition-colors hover:bg-accent",
                    reacted && "border-primary/60 bg-accent text-accent-foreground",
                  )}
                >
                  <span className="text-sm leading-none">{r.emoji}</span>
                  <span className="font-medium">{r.users.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!message.deleted && (
        <div className="flex items-center gap-0.5 self-center rounded-full border bg-card p-0.5 opacity-0 shadow-sm transition-opacity focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100 [@media(hover:none)]:opacity-100">
          <ReactionPopover onPick={(e) => onReact(message, e)}>
            <button
              type="button"
              aria-label="Add reaction"
              title="React"
              className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [@media(hover:none)]:hidden"
            >
              <SmilePlus className="h-4 w-4" />
            </button>
          </ReactionPopover>
          <button
            type="button"
            aria-label="Reply"
            title="Reply"
            onClick={() => onReply(message)}
            className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [@media(hover:none)]:hidden"
          >
            <Reply className="h-4 w-4" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Message options"
                title="More"
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align={mine ? "end" : "start"} className="w-44">
              {/* Touch devices hide the toolbar buttons above, so the menu carries them. */}
              <div className="hidden justify-between px-1 pb-1 [@media(hover:none)]:flex">
                {QUICK_REACTIONS.map((e) => (
                  <DropdownMenuItem key={e} onSelect={() => onReact(message, e)} className="px-1.5 text-lg">
                    {e}
                  </DropdownMenuItem>
                ))}
              </div>
              <DropdownMenuItem onSelect={() => onReply(message)} className="[@media(hover:hover)]:hidden">
                <Reply /> Reply
              </DropdownMenuItem>
              {message.content && (
                <DropdownMenuItem onSelect={copy}>
                  <Copy /> Copy text
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => onPin(message, pinned)}>
                {pinned ? <PinOff /> : <Pin />} {pinned ? "Unpin" : "Pin"}
              </DropdownMenuItem>
              {mine && (
                <>
                  <DropdownMenuItem onSelect={() => onEdit(message)}>
                    <Pencil /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem destructive onSelect={() => onDelete(message)}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}

export const MessageBubble = memo(MessageBubbleImpl);
