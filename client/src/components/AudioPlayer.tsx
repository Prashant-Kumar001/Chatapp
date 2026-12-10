import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { assetUrl } from "@/lib/upload";
import { cn, formatDuration } from "@/lib/utils";

const SPEEDS = [1, 1.5, 2] as const;
let playing: HTMLAudioElement | null = null; // only one voice message plays at a time

/** A compact voice-message player: play/pause, seek bar, time left, and 1×/1.5×/2× speed. */
export function AudioPlayer({
  url,
  duration,
  mine,
}: {
  url: string;
  duration?: number | null;
  mine: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  // MediaRecorder files often report an unknown length, so trust the recorded duration.
  const total = duration && duration > 0 ? duration : 0;

  useEffect(() => {
    const el = audio.current;
    return () => {
      if (el && playing === el) playing = null;
    };
  }, []);

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      if (playing && playing !== el) playing.pause();
      playing = el;
      el.playbackRate = speed;
      void el.play().catch(() => setIsPlaying(false));
    } else {
      el.pause();
    }
  };

  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
    setSpeed(next);
    if (audio.current) audio.current.playbackRate = next;
  };

  const shown = isPlaying || time > 0 ? Math.max(total - time, 0) : total;

  return (
    <div
      className="flex min-w-52 items-center gap-2"
      role="group"
      aria-label="Voice message"
    >
      <audio
        ref={audio}
        src={assetUrl(url)}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setTime(0);
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={isPlaying ? "Pause voice message" : "Play voice message"}
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
          mine
            ? "bg-white/25 hover:bg-white/35"
            : "bg-primary text-primary-foreground hover:bg-primary/90",
        )}
      >
        {isPlaying ? (
          <Pause className="h-4 w-4" />
        ) : (
          <Play className="h-4 w-4" />
        )}
      </button>
      <input
        type="range"
        min={0}
        max={Math.max(total, 1)}
        step={0.1}
        value={Math.min(time, Math.max(total, 1))}
        aria-label="Seek"
        onChange={(e) => {
          const t = Number(e.target.value);
          if (audio.current) audio.current.currentTime = t;
          setTime(t);
        }}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-current"
      />
      <span className="w-9 shrink-0 text-right text-xs tabular-nums opacity-80">
        {formatDuration(shown)}
      </span>
      <button
        type="button"
        onClick={cycleSpeed}
        aria-label={`Playback speed ${speed}×`}
        className={cn(
          "shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold",
          mine
            ? "bg-white/20 hover:bg-white/30"
            : "bg-secondary hover:bg-accent",
        )}
      >
        {speed}×
      </button>
    </div>
  );
}
