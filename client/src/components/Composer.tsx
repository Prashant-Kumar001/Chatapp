import {
  FileText,
  Loader2,
  Mic,
  Paperclip,
  Pencil,
  Reply,
  SendHorizontal,
  Smile,
  X,
} from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { EmojiPicker } from "@/components/EmojiPicker";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/UserAvatar";
import { VoiceRecorder, canRecordVoice } from "@/components/VoiceRecorder";
import { errorMessage } from "@/lib/api";
import { messageSummary } from "@/lib/conversation";
import { formatBytes } from "@/lib/format";
import { emitTyping } from "@/lib/socket";
import type { UploadResult } from "@/lib/types";
import { MAX_UPLOAD_BYTES, uploadFile } from "@/lib/upload";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import { INTRO_MAX_CHARS } from "@/lib/conversation";
import { useChatStore } from "@/store/chat";

const MAX_LENGTH = 4000;
const MAX_PENDING = 5;
const TYPING_IDLE_MS = 2000;

interface Pending {
  key: string;
  file: File;
  previewUrl?: string;
  progress: number;
  status: "uploading" | "done" | "error";
  result?: UploadResult;
  error?: string;
  abort: () => void;
}

export interface ComposerHandle {
  addFiles: (files: File[]) => void;
}

let keyCounter = 0;

export const Composer = forwardRef<
  ComposerHandle,
  { conversationId: string; intro?: boolean }
>(function Composer({ conversationId, intro = false }, ref) {
  const meId = useAuthStore((s) => s.user?.id ?? "");
  const limit = intro ? INTRO_MAX_CHARS : MAX_LENGTH;
  const sendMessage = useChatStore((s) => s.sendMessage);
  const editMessage = useChatStore((s) => s.editMessage);
  const replyTo = useChatStore((s) => s.replyTo);
  const editing = useChatStore((s) => s.editing);
  const setReplyTo = useChatStore((s) => s.setReplyTo);
  const setEditing = useChatStore((s) => s.setEditing);

  const [text, setText] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  // @mention picker (groups only)
  const members = useChatStore((s) => {
    const c = s.conversations.find((x) => x.id === conversationId);
    return c?.isGroup ? c.participants : undefined;
  });
  const [caret, setCaret] = useState(0);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [mentionClosed, setMentionClosed] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingRef = useRef(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const pendingRef = useRef<Pending[]>([]);
  pendingRef.current = pending;

  const setTyping = (value: boolean) => {
    if (typingRef.current === value) return;
    typingRef.current = value;
    emitTyping(conversationId, value);
  };

  // Don't leave "typing…" hanging on the other side when leaving the conversation, and stop
  // any in-flight uploads (the component is keyed by conversation, so this runs on every switch).
  useEffect(
    () => () => {
      clearTimeout(idleTimer.current);
      if (typingRef.current) emitTyping(conversationId, false);
      for (const p of pendingRef.current) {
        if (p.status === "uploading") p.abort();
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      }
    },
    [conversationId],
  );

  /* ---- auto-grow ---- */
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  /* ---- entering / leaving edit mode, and replying ---- */
  const editingId = editing?.id;
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) {
      setText(editing.content);
      wasEditing.current = true;
      requestAnimationFrame(() => {
        const el = inputRef.current;
        el?.focus();
        el?.setSelectionRange(el.value.length, el.value.length);
      });
    } else if (wasEditing.current) {
      wasEditing.current = false;
      setText("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  useEffect(() => {
    if (replyTo) inputRef.current?.focus();
  }, [replyTo?.id]);

  /* ---- attachments ---- */
  const patchPending = useCallback((key: string, patch: Partial<Pending>) => {
    setPending((prev) =>
      prev.map((p) => (p.key === key ? { ...p, ...patch } : p)),
    );
  }, []);

  const addFiles = useCallback(
    (files: File[]) => {
      if (intro) {
        toast.error("You can share files once they accept your request");
        return;
      }
      if (editing) {
        toast.error("Finish editing before attaching files");
        return;
      }
      const room = MAX_PENDING - pendingRef.current.length;
      if (files.length > room)
        toast.error(`You can attach up to ${MAX_PENDING} files at a time`);

      for (const file of files.slice(0, Math.max(room, 0))) {
        if (file.size > MAX_UPLOAD_BYTES) {
          toast.error(`${file.name} is larger than 10 MB`);
          continue;
        }
        if (file.size === 0) {
          toast.error(`${file.name} is empty`);
          continue;
        }
        const key = `f${++keyCounter}`;
        const handle = uploadFile(file, (fraction) =>
          patchPending(key, { progress: fraction }),
        );
        const entry: Pending = {
          key,
          file,
          previewUrl: file.type.startsWith("image/")
            ? URL.createObjectURL(file)
            : undefined,
          progress: 0,
          status: "uploading",
          abort: handle.abort,
        };
        setPending((prev) => [...prev, entry]);
        handle.promise.then(
          (result) =>
            patchPending(key, { status: "done", progress: 1, result }),
          (err: unknown) =>
            patchPending(key, { status: "error", error: errorMessage(err) }),
        );
      }
    },
    [editing, intro, patchPending],
  );

  useImperativeHandle(ref, () => ({ addFiles }), [addFiles]);

  const removePending = (key: string) => {
    const p = pendingRef.current.find((x) => x.key === key);
    if (p?.status === "uploading") p.abort();
    if (p?.previewUrl) URL.revokeObjectURL(p.previewUrl);
    setPending((prev) => prev.filter((x) => x.key !== key));
  };

  /* ---- @mentions ---- */
  const mentionQuery = useMemo(() => {
    if (!members) return null;
    const m = /(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]*)$/.exec(text.slice(0, caret));
    return m ? m[1]!.toLowerCase() : null;
  }, [members, text, caret]);
  const mentionMatches = useMemo(() => {
    if (mentionQuery === null || !members || mentionClosed) return [];
    return members
      .filter(
        (p) =>
          p.id !== meId &&
          !p.deleted &&
          (p.username.toLowerCase().startsWith(mentionQuery) ||
            p.displayName.toLowerCase().includes(mentionQuery)),
      )
      .slice(0, 6);
  }, [members, mentionQuery, mentionClosed, meId]);
  const pickerOpen = mentionMatches.length > 0;
  const activeMention = Math.min(
    mentionIdx,
    Math.max(mentionMatches.length - 1, 0),
  );

  const pickMention = (username: string) => {
    if (mentionQuery === null) return;
    const start = caret - mentionQuery.length - 1;
    const insert = `@${username} `;
    const next = text.slice(0, start) + insert + text.slice(caret);
    if (next.length > limit) return;
    setText(next);
    setMentionIdx(0);
    const pos = start + insert.length;
    setCaret(pos);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  /* ---- typing indicator ---- */
  const onChange = (value: string, caretPos = value.length) => {
    setText(value);
    setCaret(caretPos);
    setMentionClosed(false);
    setMentionIdx(0);
    if (editing) return;
    if (value.trim()) {
      setTyping(true);
      clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(() => setTyping(false), TYPING_IDLE_MS);
    } else {
      clearTimeout(idleTimer.current);
      setTyping(false);
    }
  };

  const insertEmoji = (emoji: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    if (next.length > limit) return;
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
    if (!editing) {
      setTyping(true);
      clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(() => setTyping(false), TYPING_IDLE_MS);
    }
  };

  const uploading = pending.some((p) => p.status === "uploading");
  const ready = pending.filter((p) => p.status === "done" && p.result);
  const canSend =
    !busy &&
    !uploading &&
    (editing ? true : text.trim().length > 0 || ready.length > 0);

  const cancelContext = () => {
    if (editing) setEditing(null);
    else if (replyTo) setReplyTo(null);
  };

  const send = async () => {
    const content = text.trim();
    clearTimeout(idleTimer.current);
    setTyping(false);

    if (editing) {
      if (!content && !editing.attachment) return;
      if (content === editing.content) {
        setEditing(null);
        return;
      }
      setBusy(true);
      try {
        await editMessage(conversationId, editing.id, content);
        setEditing(null);
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
      return;
    }

    if (uploading || (!content && ready.length === 0)) return;

    const reply = replyTo;
    // Clear the box immediately; put things back if the first send fails.
    setText("");
    setReplyTo(null);
    inputRef.current?.focus();

    const batch = ready.length > 0 ? ready : [null];
    for (let i = 0; i < batch.length; i++) {
      const item = batch[i];
      try {
        await sendMessage(conversationId, {
          content: i === 0 ? content : "",
          replyTo: i === 0 ? (reply?.id ?? null) : null,
          attachmentId: item?.result?.id ?? null,
        });
        if (item) {
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
          setPending((prev) => prev.filter((x) => x.key !== item.key));
        }
      } catch (err) {
        if (i === 0) {
          setText((cur) => (cur ? `${content}\n${cur}` : content));
          if (reply) setReplyTo(reply);
        }
        toast.error(errorMessage(err));
        break;
      }
    }
  };

  const sendVoice = async (blob: Blob, seconds: number) => {
    const reply = replyTo;
    try {
      const file = new File([blob], "voice", { type: blob.type });
      const uploaded = await uploadFile(file, () => undefined, seconds).promise;
      await sendMessage(conversationId, {
        content: "",
        replyTo: reply?.id ?? null,
        attachmentId: uploaded.id,
      });
      setReplyTo(null);
      setRecording(false);
    } catch (err) {
      toast.error(errorMessage(err));
      throw err;
    }
  };

  const contextBar = editing ? (
    <ContextBar
      icon={<Pencil className="h-4 w-4" />}
      title="Editing message"
      text={messageSummary(editing)}
      onClose={cancelContext}
    />
  ) : replyTo ? (
    <ContextBar
      icon={<Reply className="h-4 w-4" />}
      title={`Replying to ${replyTo.sender === meId ? "yourself" : (replyTo.senderName ?? "message")}`}
      text={messageSummary(replyTo)}
      onClose={cancelContext}
    />
  ) : null;

  return (
    <div className="relative border-t bg-card px-3 pb-3 pt-2">
      {pickerOpen && (
        <ul
          role="listbox"
          aria-label="Mention someone"
          className="absolute bottom-full left-3 z-30 mb-1 w-72 max-w-[calc(100%-1.5rem)] overflow-hidden rounded-xl border bg-popover p-1 shadow-lg animate-in fade-in slide-in-from-bottom-1"
        >
          {mentionMatches.map((p, i) => (
            <li
              key={p.id}
              role="option"
              aria-selected={i === activeMention}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus (and the caret) in the textarea
                pickMention(p.username);
              }}
              onMouseEnter={() => setMentionIdx(i)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5",
                i === activeMention && "bg-accent",
              )}
            >
              <UserAvatar
                id={p.id}
                name={p.displayName}
                src={p.avatarUrl}
                className="h-7 w-7 text-[10px]"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {p.displayName}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  @{p.username}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {contextBar}

      {pending.length > 0 && (
        <ul
          className="thin-scroll mb-2 flex gap-2 overflow-x-auto pb-1"
          aria-label="Attachments"
        >
          {pending.map((p) => (
            <PendingChip
              key={p.key}
              item={p}
              onRemove={() => removePending(p.key)}
            />
          ))}
        </ul>
      )}

      {recording ? (
        <VoiceRecorder
          onDone={sendVoice}
          onCancel={() => setRecording(false)}
        />
      ) : (
        <form
          className="flex items-end gap-1 rounded-3xl border bg-secondary/60 p-1.5 transition-shadow focus-within:border-primary/40 focus-within:shadow-[0_0_0_3px_hsl(var(--primary)/0.15)]"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            data-testid="file-input"
            onChange={(e) => {
              addFiles([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          {!intro && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-9 w-9 shrink-0 rounded-full text-muted-foreground"
              aria-label="Attach files"
              title="Attach files"
              disabled={!!editing}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip />
            </Button>
          )}

          <Textarea
            ref={inputRef}
            value={text}
            rows={1}
            maxLength={limit}
            autoFocus
            aria-label="Message"
            placeholder={
              editing
                ? "Edit your message…"
                : intro
                  ? "Introduce yourself…"
                  : "Write a message…"
            }
            className="max-h-40 min-h-9 flex-1 resize-none border-0 bg-transparent px-2 py-2 text-base shadow-none sm:text-sm focus-visible:ring-0 focus-visible:ring-offset-0"
            onChange={(e) => onChange(e.target.value, e.target.selectionStart)}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files];
              if (files.length > 0) {
                e.preventDefault();
                addFiles(files);
              }
            }}
            onKeyDown={(e) => {
              if (pickerOpen && !e.nativeEvent.isComposing) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const n = mentionMatches.length;
                  setMentionIdx(
                    (activeMention + (e.key === "ArrowDown" ? 1 : n - 1)) % n,
                  );
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  pickMention(mentionMatches[activeMention]!.username);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMentionClosed(true);
                  return;
                }
              }
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void send();
              } else if (e.key === "Escape" && (editing || replyTo)) {
                e.preventDefault();
                cancelContext();
              }
            }}
          />

          <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-9 w-9 shrink-0 rounded-full text-muted-foreground"
                aria-label="Insert emoji"
                title="Emoji"
              >
                <Smile />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="end"
              className="p-3"
              onCloseAutoFocus={(e) => e.preventDefault()}
            >
              <EmojiPicker onPick={insertEmoji} />
            </PopoverContent>
          </Popover>

          {!editing &&
          !intro &&
          text.trim().length === 0 &&
          pending.length === 0 &&
          canRecordVoice() ? (
            <Button
              type="button"
              size="icon"
              className="h-9 w-9 shrink-0 rounded-full"
              aria-label="Record voice message"
              title="Record a voice message"
              onClick={() => setRecording(true)}
            >
              <Mic />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              className={cn(
                "h-9 w-9 shrink-0 rounded-full",
                editing && "bg-emerald-600 hover:bg-emerald-600/90",
              )}
              disabled={!canSend}
              aria-label={editing ? "Save edit" : "Send message"}
            >
              {busy || uploading ? (
                <Loader2 className="animate-spin" />
              ) : (
                <SendHorizontal />
              )}
            </Button>
          )}
        </form>
      )}
    </div>
  );
});

function ContextBar({
  icon,
  title,
  text,
  onClose,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  onClose: () => void;
}) {
  return (
    <div className="mb-2 flex items-center gap-2 rounded-xl border-l-4 border-primary bg-primary/5 py-1.5 pl-3 pr-1.5 animate-in fade-in slide-in-from-bottom-1">
      <span className="text-primary">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-semibold text-primary">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{text}</p>
      </div>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-7 w-7 rounded-full"
        onClick={onClose}
        aria-label="Cancel"
      >
        <X />
      </Button>
    </div>
  );
}

function PendingChip({
  item,
  onRemove,
}: {
  item: Pending;
  onRemove: () => void;
}) {
  const failed = item.status === "error";
  return (
    <li
      className={cn(
        "relative shrink-0 overflow-hidden rounded-xl border bg-background",
        item.previewUrl
          ? "h-16 w-16"
          : "flex h-16 w-48 items-center gap-2 px-2.5",
        failed && "border-destructive",
      )}
      title={failed ? item.error : item.file.name}
    >
      {item.previewUrl ? (
        <img
          src={item.previewUrl}
          alt={item.file.name}
          className="h-full w-full object-cover"
        />
      ) : (
        <>
          <FileText className="h-6 w-6 shrink-0 text-primary" />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium">{item.file.name}</p>
            <p
              className={cn(
                "text-xs",
                failed ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {failed ? "Failed" : formatBytes(item.file.size)}
            </p>
          </div>
        </>
      )}
      {item.status === "uploading" && (
        <div
          className="absolute inset-x-0 bottom-0 h-1 bg-black/10"
          role="progressbar"
          aria-valuenow={Math.round(item.progress * 100)}
        >
          <div
            className="h-full bg-primary transition-[width]"
            style={{ width: `${Math.round(item.progress * 100)}%` }}
          />
        </div>
      )}
      {failed && item.previewUrl && (
        <div className="absolute inset-0 flex items-center justify-center bg-destructive/60 text-xs font-semibold text-white">
          Failed
        </div>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${item.file.name}`}
        className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
      >
        <X className="h-3 w-3" />
      </button>
    </li>
  );
}
