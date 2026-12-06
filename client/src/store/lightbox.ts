import { create } from "zustand";

interface LightboxState {
  image: { url: string; name: string } | null;
  open: (image: { url: string; name: string }) => void;
  close: () => void;
}

export const useLightbox = create<LightboxState>((set) => ({
  image: null,
  open: (image) => set({ image }),
  close: () => set({ image: null }),
}));
