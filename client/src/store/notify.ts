import { create } from "zustand";

const KEY = "chatter.notify";

interface Saved {
  desktop: boolean;
  sound: boolean;
  muted: string[];
}

const defaults: Saved = { desktop: false, sound: true, muted: [] };

/** localStorage can throw (private mode, blocked storage), so every access is guarded. */
function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw) as Partial<Saved>;
    return {
      desktop: p.desktop === true,
      sound: p.sound !== false,
      muted: Array.isArray(p.muted)
        ? p.muted.filter((x): x is string => typeof x === "string")
        : [],
    };
  } catch {
    return defaults;
  }
}

function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export const notificationsSupported = () =>
  typeof window !== "undefined" && "Notification" in window;
export const notificationPermission = ():
  | NotificationPermission
  | "unsupported" =>
  notificationsSupported() ? Notification.permission : "unsupported";

interface NotifyState extends Saved {
  /** Turns desktop notifications on, asking the browser for permission first. Resolves to the final setting. */
  setDesktop: (on: boolean) => Promise<boolean>;
  setSound: (on: boolean) => void;
  toggleMuted: (conversationId: string) => void;
  isMuted: (conversationId: string) => boolean;
}

export const useNotifyStore = create<NotifyState>((set, get) => {
  const persist = () => {
    const { desktop, sound, muted } = get();
    save({ desktop, sound, muted });
  };
  return {
    ...load(),

    setDesktop: async (on) => {
      if (!on) {
        set({ desktop: false });
        persist();
        return false;
      }
      if (!notificationsSupported()) return false;
      let permission = Notification.permission;
      if (permission === "default")
        permission = await Notification.requestPermission();
      const granted = permission === "granted";
      set({ desktop: granted });
      persist();
      return granted;
    },

    setSound: (sound) => {
      set({ sound });
      persist();
    },

    toggleMuted: (id) => {
      set((s) => ({
        muted: s.muted.includes(id)
          ? s.muted.filter((x) => x !== id)
          : [...s.muted, id],
      }));
      persist();
      // Tell the server too, so it doesn't wake this device for a chat that's muted here.
      void import("@/lib/push").then((m) => m.syncMutedChats(get().muted));
    },

    isMuted: (id) => get().muted.includes(id),
  };
});

let audio: AudioContext | null = null;

/** A short two-note chime made with WebAudio, so there is no sound file to ship. */
export function playPing() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    // Browsers keep the context suspended until the page has had a user gesture; that's fine, we just stay silent.
    if (audio.state === "suspended") void audio.resume().catch(() => undefined);
    const now = audio.currentTime;
    [880, 1318.5].forEach((freq, i) => {
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = now + i * 0.09;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain).connect(audio!.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  } catch {
    /* sound is a nicety, never an error */
  }
}

/** The chat page listens for this to open the right conversation when a desktop notification is clicked. */
export const OPEN_CHAT_EVENT = "chatter:open-chat";

export function showDesktopNotification(
  title: string,
  body: string,
  conversationId: string,
) {
  if (!notificationsSupported() || Notification.permission !== "granted")
    return;
  try {
    const n = new Notification(title, { body, tag: conversationId });
    n.onclick = () => {
      window.focus();
      window.dispatchEvent(
        new CustomEvent(OPEN_CHAT_EVENT, { detail: conversationId }),
      );
      n.close();
    };
  } catch {
    /* some mobile browsers only allow notifications from a service worker */
  }
}
