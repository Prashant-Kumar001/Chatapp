import { create } from "zustand";
import { ApiError, api, setUnauthorizedHandler } from "@/lib/api";
import { clearToken, getToken, setToken } from "@/lib/session";
import type { AuthResponse, User } from "@/lib/types";

interface AuthState {
  user: User | null;
  token: string | null;
  status: "loading" | "authed" | "guest";
  init: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  register: (
    username: string,
    displayName: string,
    password: string,
    email?: string,
  ) => Promise<void>;
  logout: () => void;
  setPrivate: (isPrivate: boolean) => Promise<void>;
  /** Replace the signed-in user (profile edits, avatar changes, `user:updated` from the server). */
  setUser: (user: User) => void;
  updateProfile: (patch: {
    displayName?: string;
    bio?: string;
    email?: string;
    status?: string;
    hideLastSeen?: boolean;
  }) => Promise<void>;
  uploadAvatar: (file: File) => Promise<void>;
  removeAvatar: () => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => {
  const accept = ({ token, user }: AuthResponse) => {
    setToken(token);
    set({ token, user, status: "authed" });
  };

  return {
    user: null,
    token: null,
    status: "loading",

    init: async () => {
      const token = getToken();
      if (!token) {
        set({ status: "guest" });
        return;
      }
      try {
        const { user } = await api.get<{ user: User }>("/auth/me");
        set({ token, user, status: "authed" });
      } catch (err) {
        // Only a 401 means the token is bad; keep it if the server was merely unreachable.
        if (err instanceof ApiError && err.status === 401) clearToken();
        set({ user: null, token: null, status: "guest" });
      }
    },

    login: async (username, password) => {
      accept(
        await api.post<AuthResponse>("/auth/login", { username, password }),
      );
    },

    register: async (username, displayName, password, email) => {
      accept(
        await api.post<AuthResponse>("/auth/register", {
          username,
          displayName,
          password,
          ...(email ? { email } : {}),
        }),
      );
    },

    setPrivate: async (isPrivate) => {
      const { user } = await api.patch<{ user: User }>("/users/me", {
        isPrivate,
      });
      set({ user });
    },

    setUser: (user) => set({ user }),

    updateProfile: async (patch) => {
      const { user } = await api.patch<{ user: User }>("/users/me", patch);
      set({ user });
    },

    uploadAvatar: async (file) => {
      const form = new FormData();
      form.append("file", file);
      const { user } = await api.upload<{ user: User }>(
        "/users/me/avatar",
        form,
      );
      set({ user });
    },

    removeAvatar: async () => {
      const { user } = await api.delete<{ user: User }>("/users/me/avatar");
      set({ user });
    },

    // Changing the password signs every other session out; this one gets a fresh token.
    changePassword: async (currentPassword, newPassword) => {
      accept(
        await api.patch<AuthResponse>("/users/me/password", {
          currentPassword,
          newPassword,
        }),
      );
    },

    deleteAccount: async (password) => {
      await api.delete("/users/me", { password });
      clearToken();
      set({ user: null, token: null, status: "guest" });
    },

    logout: () => {
      if (get().status === "guest") return;
      const oldToken = get().token ?? getToken(); // captured now: it is cleared just below
      void import("@/lib/push").then((m) => m.forgetPushSubscription(oldToken));
      clearToken();
      // The chat page unmounts on this change, which disconnects the socket and resets chat state.
      set({ user: null, token: null, status: "guest" });
    },
  };
});

setUnauthorizedHandler(() => useAuthStore.getState().logout());
