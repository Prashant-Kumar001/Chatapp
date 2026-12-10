import webpush from "web-push";
import { config } from "../config";
import { PushSubscription } from "../models/PushSubscription";
import { connectionCount } from "../socket/io";
import type { ConversationMembers } from "../types";

export const pushEnabled = Boolean(
  config.vapidPublicKey && config.vapidPrivateKey,
);

if (pushEnabled) {
  const subject =
    config.vapidSubject ??
    (config.appUrl.startsWith("https://")
      ? config.appUrl
      : "mailto:admin@example.com");
  webpush.setVapidDetails(
    subject,
    config.vapidPublicKey!,
    config.vapidPrivateKey!,
  );
} else if (config.isProd) {
  console.warn(
    "[push] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not set: push notifications are disabled.",
  );
}

interface PushMessage {
  conversation: string;
  senderName?: string;
  content: string;
  attachment?: { kind: string; name: string } | null;
  mentions: string[];
}

const preview = (m: PushMessage) => {
  const text = m.content.trim();
  if (text) return text.length > 120 ? `${text.slice(0, 117)}…` : text;
  if (m.attachment?.kind === "image") return "📷 Photo";
  if (m.attachment?.kind === "audio") return "🎤 Voice message";
  return m.attachment ? `📎 ${m.attachment.name}` : "New message";
};

/**
 * Wake devices of people who are not connected right now. People with the app open get the message over the
 * socket (and a local notification), so they are skipped. Dead subscriptions (404/410) are removed.
 */
export async function pushNewMessage(
  conv: ConversationMembers & { name?: string },
  sender: string,
  m: PushMessage,
) {
  if (!pushEnabled) return;
  if (conv.status === "declined") return;
  const recipients = conv.participants
    .map(String)
    .filter((id) => id !== sender && connectionCount(id) === 0);
  if (recipients.length === 0) return;

  const subs = await PushSubscription.find({
    user: { $in: recipients },
  } as never).lean<
    {
      _id: unknown;
      user: { toString(): string };
      endpoint: string;
      keys: { p256dh: string; auth: string };
      muted?: string[];
    }[]
  >();

  const sender_ = m.senderName ?? "Someone";
  for (const sub of subs) {
    if (sub.muted?.includes(m.conversation)) continue;
    const mentioned = m.mentions.includes(sub.user.toString());
    const pending = conv.status === "pending";
    const payload = JSON.stringify({
      title: conv.isGroup ? (conv.name ?? "Group") : sender_,
      body: pending
        ? `${sender_} sent you a message request`
        : conv.isGroup
          ? `${sender_}${mentioned ? " mentioned you" : ""}: ${preview(m)}`
          : preview(m),
      conversationId: m.conversation,
      tag: m.conversation, // a newer message replaces the previous one for the same chat
    });
    webpush
      .sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, {
        TTL: 60 * 60 * 24,
        urgency: "high",
      })
      .catch(async (err: { statusCode?: number }) => {
        if (err.statusCode === 404 || err.statusCode === 410)
          await PushSubscription.deleteOne({ endpoint: sub.endpoint });
        else console.error("[push] send failed:", err.statusCode ?? err);
      });
  }
}
