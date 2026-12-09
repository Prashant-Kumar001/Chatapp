import { create } from "zustand";

/** Accent colours and chat wallpaper. Per device (localStorage); applied as data attributes read by index.css. */
export const ACCENTS = [
  { id: "indigo", label: "Indigo", swatch: "hsl(243 75% 59%)" },
  { id: "violet", label: "Violet", swatch: "hsl(262 80% 58%)" },
  { id: "rose", label: "Rose", swatch: "hsl(346 80% 56%)" },
  { id: "emerald", label: "Emerald", swatch: "hsl(158 72% 36%)" },
  { id: "amber", label: "Amber", swatch: "hsl(28 92% 44%)" },
  { id: "sky", label: "Sky", swatch: "hsl(205 85% 45%)" },
] as const;

export const TONES = [
  { id: "default", label: "Default", swatch: "hsl(226 30% 96.5%)" },
  { id: "warm", label: "Warm", swatch: "hsl(38 40% 92%)" },
  { id: "mint", label: "Mint", swatch: "hsl(150 30% 92%)" },
  { id: "sky", label: "Sky", swatch: "hsl(205 45% 92%)" },
  { id: "rose", label: "Rose", swatch: "hsl(345 40% 93%)" },
] as const;

export const PATTERNS = [
  { id: "dots", label: "Dots" },
  { id: "grid", label: "Grid" },
  { id: "lines", label: "Lines" },
  { id: "none", label: "Plain" },
] as const;

export type AccentId = (typeof ACCENTS)[number]["id"];
export type ToneId = (typeof TONES)[number]["id"];
export type PatternId = (typeof PATTERNS)[number]["id"];

interface Saved {
  accent: AccentId;
  tone: ToneId;
  pattern: PatternId;
}

const KEY = "chatter.appearance";
const defaults: Saved = { accent: "indigo", tone: "default", pattern: "dots" };

const pick = <T extends { id: string }>(list: readonly T[], v: unknown, fallback: T["id"]) =>
  (list.some((x) => x.id === v) ? v : fallback) as T["id"];

function load(): Saved {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Saved>;
    return {
      accent: pick(ACCENTS, p.accent, defaults.accent),
      tone: pick(TONES, p.tone, defaults.tone),
      pattern: pick(PATTERNS, p.pattern, defaults.pattern),
    };
  } catch {
    return defaults;
  }
}

function apply(s: Saved) {
  const root = document.documentElement;
  root.dataset.accent = s.accent;
  root.dataset.tone = s.tone;
  root.dataset.pattern = s.pattern;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

interface AppearanceState extends Saved {
  setAccent: (a: AccentId) => void;
  setTone: (t: ToneId) => void;
  setPattern: (p: PatternId) => void;
  reset: () => void;
}

export const useAppearanceStore = create<AppearanceState>((set, get) => {
  const initial = load();
  apply(initial); // before first paint, like the theme
  const update = (patch: Partial<Saved>) => {
    const next = { accent: get().accent, tone: get().tone, pattern: get().pattern, ...patch };
    apply(next);
    set(next);
  };
  return {
    ...initial,
    setAccent: (accent) => update({ accent }),
    setTone: (tone) => update({ tone }),
    setPattern: (pattern) => update({ pattern }),
    reset: () => update(defaults),
  };
});
