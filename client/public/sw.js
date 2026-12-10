/* Chatter service worker: shows push notifications and opens the right chat when one is clicked.
   It deliberately caches nothing, so a new deploy is never hidden behind a stale copy of the app. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Chatter";
  event.waitUntil(
    (async () => {
      // If the person is looking at the app right now, the app itself already shows the message.
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (open.some((c) => c.visibilityState === "visible" && c.focused)) return;
      await self.registration.showNotification(title, {
        body: data.body || "",
        tag: data.tag || undefined,
        renotify: Boolean(data.tag),
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        data: { conversationId: data.conversationId || null },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data && event.notification.data.conversationId;
  const path = id ? `/c/${id}` : "/";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if ("focus" in w) {
          await w.focus();
          w.postMessage({ type: "open-chat", id });
          return;
        }
      }
      await self.clients.openWindow(path);
    })(),
  );
});
