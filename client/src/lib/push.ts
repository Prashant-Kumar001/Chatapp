import { api } from "@/lib/api";
import { SERVER_URL } from "@/lib/env";
import { useNotifyStore } from "@/store/notify";

/** Web push needs a service worker, the Push API and notifications. iOS only allows it for an installed app. */
export const pushSupported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

export type PushState = "unsupported" | "unavailable" | "blocked" | "off" | "on";

const urlBase64ToBytes = (b64: string) => {
  const padded = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Registered once at start-up (see main.tsx). */
export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    // A click on a notification while the app is open arrives here as a message from the worker.
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data?.type === "open-chat" && e.data.id) {
        window.dispatchEvent(new CustomEvent("chatter:open-chat", { detail: e.data.id }));
      }
    });
  });
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

const body = (sub: PushSubscription) => {
  const json = sub.toJSON();
  return { endpoint: sub.endpoint, keys: json.keys, muted: useNotifyStore.getState().muted };
};

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  try {
    const { publicKey } = await api.get<{ publicKey: string | null }>("/push/key");
    if (!publicKey) return "unavailable";
  } catch {
    return "unavailable";
  }
  return (await currentSubscription()) && Notification.permission === "granted" ? "on" : "off";
}

/** Ask permission, subscribe this browser, and tell the server where to send pushes. */
export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  const { publicKey } = await api.get<{ publicKey: string | null }>("/push/key");
  if (!publicKey) return "unavailable";
  const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(publicKey) }));
  await api.post("/push/subscribe", body(sub));
  return "on";
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await api.delete("/push/subscribe", { endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

/** After sign-in: if this browser is already subscribed, point the subscription at the signed-in account. */
export async function syncPushSubscription() {
  try {
    if (!pushSupported() || Notification.permission !== "granted") return;
    const sub = await currentSubscription();
    if (sub) await api.post("/push/subscribe", body(sub));
  } catch {
    /* best effort */
  }
}

/** Before sign-out: this browser must stop receiving the account's notifications. */
export async function forgetPushSubscription(token: string | null) {
  try {
    if (!pushSupported() || !token) return;
    const sub = await currentSubscription();
    // The session is being cleared, so the old token is passed explicitly.
    if (sub) {
      await fetch(`${SERVER_URL}/api/push/subscribe`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
    }
  } catch {
    /* best effort */
  }
}

/** Keep the server's copy of "chats muted on this device" current. */
export async function syncMutedChats(muted: string[]) {
  try {
    if (!pushSupported() || Notification.permission !== "granted") return;
    const sub = await currentSubscription();
    if (sub) await api.put("/push/muted", { endpoint: sub.endpoint, muted });
  } catch {
    /* best effort */
  }
}
