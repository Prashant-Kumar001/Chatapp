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
  ) => Promise<void>;
  logout: () => void;
  setPrivate: (isPrivate: boolean) => Promise<void>;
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

    register: async (username, displayName, password) => {
      accept(
        await api.post<AuthResponse>("/auth/register", {
          username,
          displayName,
          password,
        }),
      );
    },

    setPrivate: async (isPrivate) => {
      const { user } = await api.patch<{ user: User }>("/users/me", {
        isPrivate,
      });
      set({ user });
    },

    logout: () => {
      if (get().status === "guest") return;
      clearToken();
      // The chat page unmounts on this change, which disconnects the socket and resets chat state.
      set({ user: null, token: null, status: "guest" });
    },
  };
});

setUnauthorizedHandler(() => useAuthStore.getState().logout());
