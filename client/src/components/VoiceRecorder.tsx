import { Loader2, SendHorizontal, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/utils";

export const MAX_VOICE_SECONDS = 10 * 60;

/** First container this browser can record that the server accepts (webm/ogg/mp4). */
function pickMime() {
  if (typeof MediaRecorder === "undefined") return undefined;
  return [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ].find((t) => MediaRecorder.isTypeSupported(t));
}

export const canRecordVoice = () =>
  typeof navigator !== "undefined" &&
  !!navigator.mediaDevices?.getUserMedia &&
  typeof MediaRecorder !== "undefined";

/**
 * Records from the microphone as soon as it mounts. Cancel throws the audio away; Send stops and hands the clip to
 * `onDone`. The microphone is always released when this unmounts.
 */
export function VoiceRecorder({
  onDone,
  onCancel,
}: {
  onDone: (blob: Blob, seconds: number) => Promise<void>;
  onCancel: () => void;
}) {
  const [seconds, setSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const discard = useRef(false);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const release = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  useEffect(() => {
    let alive = true;
    // React StrictMode (npm run dev) mounts, cleans up and mounts again; the cleanup below sets this flag,
    // so reset it or the second recording would be thrown away on Send.
    discard.current = false;
    chunks.current = [];
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (!alive) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = s;
        const mimeType = pickMime();
        const rec = new MediaRecorder(s, {
          ...(mimeType ? { mimeType } : {}),
          audioBitsPerSecond: 32_000,
        });
        recorder.current = rec;
        rec.ondataavailable = (e) =>
          e.data.size > 0 && chunks.current.push(e.data);
        rec.onstop = () => {
          const elapsed = (Date.now() - startedAt.current) / 1000;
          release();
          if (discard.current) return;
          const blob = new Blob(chunks.current, {
            type: rec.mimeType || mimeType || "audio/webm",
          });
          if (elapsed < 0.6 || blob.size === 0) {
            toast.error("Recording too short. Hold on a little longer.");
            cancelRef.current();
            return;
          }
          setSending(true);
          doneRef.current(blob, elapsed).catch(() => cancelRef.current());
        };
        startedAt.current = Date.now();
        rec.start(250);
      })
      .catch(() => {
        if (!alive) return;
        toast.error(
          "Can't use the microphone. Allow microphone access for this site and try again.",
        );
        cancelRef.current();
      });
    return () => {
      alive = false;
      discard.current = true;
      if (recorder.current && recorder.current.state !== "inactive")
        recorder.current.stop();
      release();
    };
  }, []);

  useEffect(() => {
    if (sending) return;
    const t = setInterval(() => {
      const s = Math.floor((Date.now() - startedAt.current) / 1000);
      setSeconds(startedAt.current ? s : 0);
      if (s >= MAX_VOICE_SECONDS) stop();
    }, 250);
    return () => clearInterval(t);
  });

  const stop = () => {
    if (recorder.current && recorder.current.state !== "inactive")
      recorder.current.stop();
  };

  return (
    <div
      className="flex items-center gap-2 rounded-3xl border bg-secondary/60 p-1.5"
      role="group"
      aria-label="Recording voice message"
    >
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-9 w-9 shrink-0 rounded-full text-muted-foreground hover:text-destructive"
        aria-label="Discard recording"
        title="Discard"
        disabled={sending}
        onClick={() => {
          discard.current = true;
          stop();
          onCancel();
        }}
      >
        <Trash2 />
      </Button>
      <span
        className="flex flex-1 items-center gap-2 text-sm tabular-nums"
        role="timer"
        aria-live="off"
      >
        <span
          className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive"
          aria-hidden
        />
        <span aria-label="Recording time">{formatDuration(seconds)}</span>
        <span className="text-xs text-muted-foreground">
          {sending ? "Sending…" : "Recording…"}
        </span>
      </span>
      <Button
        type="button"
        className="h-9 shrink-0 gap-1.5 rounded-full px-3.5"
        aria-label="Send voice message"
        disabled={sending}
        onClick={stop}
      >
        {sending ? <Loader2 className="animate-spin" /> : <SendHorizontal />}
        <span className="sr-only sm:not-sr-only">
          {sending ? "Sending" : "Send"}
        </span>
      </Button>
    </div>
  );
}
