import {
  Ban,
  Check,
  CheckCheck,
  Copy,
  Download,
  Flag,
  Forward,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Reply,
  SmilePlus,
  Star,
  Trash2,
} from "lucide-react";
import { memo, useMemo, useRef, useState, type TouchEvent } from "react";
import { AudioPlayer } from "@/components/AudioPlayer";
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
  /** I starred this message (private bookmark). */
  starred: boolean;
  nameOf: (userId: string) => string;
  /** Username of a group member, to recognise `@username` tokens that were real mentions. */
  usernameOf: (userId: string) => string | undefined;
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onDelete: (m: Message) => void;
  onReact: (m: Message, emoji: string) => void;
  onJump: (messageId: string) => void;
  onPin: (m: Message, pinned: boolean) => void;
  onStar: (m: Message, starred: boolean) => void;
  onForward: (m: Message) => void;
  /** Report the sender of a message from someone else. */
  onReport: (m: Message) => void;
  onOpenImage: (a: Attachment) => void;
}

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;
const MENTION_SPLIT = /((?<![a-zA-Z0-9_])@[a-zA-Z0-9_]{1,30})/g;

/** `@username` that really mentioned someone in this message is highlighted; any other @text stays plain. */
function WithMentions({
  text,
  mentions,
  meId,
  mine,
}: {
  text: string;
  mentions: Map<string, string>;
  meId: string;
  mine: boolean;
}) {
  if (mentions.size === 0 || !text.includes("@")) return <>{text}</>;
  return (
    <>
      {text.split(MENTION_SPLIT).map((part, i) => {
        const target =
          i % 2 === 1 ? mentions.get(part.slice(1).toLowerCase()) : undefined;
        if (!target) return part;
        return (
          <span
            key={i}
            data-mention={target === meId ? "me" : "other"}
            className={cn(
              "rounded px-0.5 font-semibold",
              mine
                ? "bg-white/20 text-white"
                : target === meId
                  ? "bg-primary/15 text-primary"
                  : "text-primary",
            )}
          >
            {part}
          </span>
        );
      })}
    </>
  );
}

/** Plain text with http(s) links made clickable and @mentions highlighted. Nothing is ever injected as HTML. */
function Linkified({
  text,
  mine,
  mentions,
  meId,
}: {
  text: string;
  mine: boolean;
  mentions: Map<string, string>;
  meId: string;
}) {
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
            className={cn(
              "break-all underline underline-offset-2",
              mine ? "text-white" : "text-primary",
            )}
          >
            {part}
          </a>
        ) : (
          <WithMentions
            key={i}
            text={part}
            mentions={mentions}
            meId={meId}
            mine={mine}
          />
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
  if (attachment.kind === "audio")
    return (
      <AudioPlayer
        url={attachment.url}
        duration={attachment.duration}
        mine={mine}
      />
    );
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
        <span className="block max-w-48 truncate text-sm font-medium">
          {attachment.name}
        </span>
        <span className="block text-xs opacity-75">
          {formatBytes(attachment.size)}
        </span>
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
    : reply.content ||
      (reply.attachmentKind === "image"
        ? "📷 Photo"
        : reply.attachmentKind === "audio"
          ? "🎤 Voice message"
          : "📎 Attachment");
  return (
    <button
      type="button"
      disabled={reply.deleted}
      onClick={() => onJump(reply.id)}
      className={cn(
        "mb-1.5 block w-full min-w-40 rounded-lg border-l-4 px-2.5 py-1.5 text-left transition-colors",
        mine
          ? "border-white/70 bg-white/15 hover:bg-white/25"
          : "border-primary bg-primary/5 hover:bg-primary/10",
        reply.deleted && "cursor-default italic opacity-70",
      )}
    >
      <span
        className={cn(
          "block truncate text-xs font-semibold",
          mine ? "text-white" : "text-primary",
        )}
      >
        {who}
      </span>
      <span className="line-clamp-2 text-xs opacity-85 [overflow-wrap:anywhere]">
        {text}
      </span>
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
  starred,
  nameOf,
  usernameOf,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onJump,
  onPin,
  onStar,
  onForward,
  onReport,
  onOpenImage,
}: Props) {
  // Touch screens have no hover toolbar: long-press a message to open its menu instead.
  const [menuOpen, setMenuOpen] = useState(false);
  const pressTimer = useRef<number | null>(null);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const cancelPress = () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  const onTouchStart = (e: TouchEvent) => {
    if (message.deleted) return;
    const t = e.touches[0];
    pressStart.current = { x: t.clientX, y: t.clientY };
    cancelPress();
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      navigator.vibrate?.(10);
      setMenuOpen(true);
    }, 450);
  };
  const onTouchMove = (e: TouchEvent) => {
    const s = pressStart.current;
    const t = e.touches[0];
    if (s && Math.hypot(t.clientX - s.x, t.clientY - s.y) > 10) cancelPress(); // the user is scrolling
  };

  // lower-cased username -> user id, for the people this message really mentioned
  const mentionMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const id of message.mentions ?? []) {
      const u = usernameOf(id);
      if (u) m.set(u.toLowerCase(), id);
    }
    return m;
  }, [message.mentions, usernameOf]);

  if (message.system) {
    return (
      <div id={`msg-${message.id}`} className="my-3 flex justify-center">
        <span className="max-w-[90%] rounded-full bg-background/80 px-3 py-1 text-center text-xs text-muted-foreground shadow-sm ring-1 ring-border">
          <span className="font-medium text-foreground/80">
            {mine ? "You" : (message.senderName ?? "Someone")}
          </span>{" "}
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
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={cancelPress}
      onTouchCancel={cancelPress}
      className={cn(
        "group relative flex items-end gap-2 [@media(hover:none)]:select-none [@media(hover:none)]:[-webkit-touch-callout:none]",
        mine ? "flex-row-reverse" : "flex-row",
        startsCluster ? "mt-3" : "mt-0.5",
        fresh && "animate-in fade-in slide-in-from-bottom-1 duration-200",
      )}
    >
      {isGroup && !mine && (
        <div className="w-7 shrink-0">
          {endsCluster && (
            <UserAvatar
              id={message.sender}
              name={nameOf(message.sender)}
              src={avatarUrl}
              className="h-7 w-7 text-[10px]"
            />
          )}
        </div>
      )}

      <div
        className={cn(
          "flex max-w-[86%] flex-col sm:max-w-[68%]",
          mine ? "items-end" : "items-start",
        )}
      >
        {showName && (
          <span className="mb-0.5 px-1 text-xs font-medium text-muted-foreground">
            {nameOf(message.sender)}
          </span>
        )}

        <div
          className={cn(
            "rounded-2xl text-sm shadow-sm",
            hasImage ? "p-1.5" : "px-3 py-2",
            mine ? "bubble-mine" : "border bg-card text-card-foreground",
            mine
              ? !startsCluster && "rounded-tr-md"
              : !startsCluster && "rounded-tl-md",
            mine
              ? !endsCluster && "rounded-br-md"
              : !endsCluster && "rounded-bl-md",
            message.deleted &&
              "border bg-transparent italic text-muted-foreground shadow-none",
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
              {message.forwarded && (
                <span
                  className={cn(
                    "mb-1 flex items-center gap-1 text-xs italic",
                    mine ? "text-white/80" : "text-muted-foreground",
                  )}
                >
                  <Forward className="h-3 w-3" /> Forwarded
                </span>
              )}
              {message.replyTo && (
                <QuotedReply
                  reply={message.replyTo}
                  mine={mine}
                  meId={meId}
                  onJump={onJump}
                />
              )}
              {message.attachment && (
                <AttachmentView
                  attachment={message.attachment}
                  mine={mine}
                  onOpenImage={onOpenImage}
                />
              )}
              {message.content && (
                <p
                  className={cn(
                    "whitespace-pre-wrap [overflow-wrap:anywhere]",
                    message.attachment && "mt-1.5",
                    hasImage && "px-1.5",
                  )}
                >
                  <Linkified
                    text={message.content}
                    mine={mine}
                    mentions={mentionMap}
                    meId={meId}
                  />
                </p>
              )}
            </>
          )}
          <span
            title={fullTime}
            className={cn(
              "mt-1 flex items-center justify-end gap-1 text-[11px] leading-none",
              hasImage && "px-1.5 pb-0.5",
              mine && !message.deleted
                ? "text-white/80"
                : "text-muted-foreground",
            )}
          >
            {starred && (
              <Star className="h-3 w-3 fill-current" aria-label="Starred" />
            )}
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
          <div
            className={cn(
              "relative z-10 -mt-1.5 flex flex-wrap gap-1 px-1",
              mine && "justify-end",
            )}
          >
            {message.reactions.map((r) => {
              const reacted = r.users.includes(meId);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  aria-pressed={reacted}
                  aria-label={`${r.emoji} ${r.users.length}`}
                  title={r.users
                    .map((u) => (u === meId ? "You" : nameOf(u)))
                    .join(", ")}
                  onClick={() => onReact(message, r.emoji)}
                  className={cn(
                    "flex items-center gap-1 rounded-full border bg-card px-1.5 py-0.5 text-xs shadow-sm transition-colors hover:bg-accent",
                    reacted &&
                      "border-primary/60 bg-accent text-accent-foreground",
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
        <div
          className={cn(
            "flex items-center gap-0.5 self-center rounded-full border bg-card p-0.5 opacity-0 shadow-sm transition-opacity focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100",
            // On touch screens the toolbar takes no space and is invisible: it only anchors the long-press menu.
            "[@media(hover:none)]:pointer-events-none [@media(hover:none)]:absolute [@media(hover:none)]:top-1/2 [@media(hover:none)]:!opacity-0",
            mine
              ? "[@media(hover:none)]:right-4"
              : "[@media(hover:none)]:left-12",
          )}
        >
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
          <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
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
            <DropdownMenuContent
              align={mine ? "end" : "start"}
              className="w-44 [@media(hover:none)]:w-64"
            >
              {/* Touch devices hide the toolbar buttons above, so the menu carries them. */}
              <div className="hidden justify-between px-1 pb-1 [@media(hover:none)]:flex">
                {QUICK_REACTIONS.map((e) => (
                  <DropdownMenuItem
                    key={e}
                    onSelect={() => onReact(message, e)}
                    className="px-1.5 text-lg"
                  >
                    {e}
                  </DropdownMenuItem>
                ))}
              </div>
              <DropdownMenuItem
                onSelect={() => onReply(message)}
                className="[@media(hover:hover)]:hidden"
              >
                <Reply /> Reply
              </DropdownMenuItem>
              {message.content && (
                <DropdownMenuItem onSelect={copy}>
                  <Copy /> Copy text
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => onForward(message)}>
                <Forward /> Forward
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onStar(message, starred)}>
                <Star className={starred ? "fill-current" : undefined} />{" "}
                {starred ? "Unstar" : "Star"}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onPin(message, pinned)}>
                {pinned ? <PinOff /> : <Pin />} {pinned ? "Unpin" : "Pin"}
              </DropdownMenuItem>
              {!mine && (
                <DropdownMenuItem onSelect={() => onReport(message)}>
                  <Flag /> Report
                </DropdownMenuItem>
              )}
              {mine && (
                <>
                  <DropdownMenuItem onSelect={() => onEdit(message)}>
                    <Pencil /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    destructive
                    onSelect={() => onDelete(message)}
                  >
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
