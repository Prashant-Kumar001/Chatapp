import { config } from "../config";

interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Sends an email through Resend's HTTPS API (works on hosts that block SMTP). Without RESEND_API_KEY the message
 * is printed to the server log instead, so password reset can be tried in development without any account.
 */
export async function sendMail(mail: Mail): Promise<void> {
  if (!config.resendApiKey) {
    console.log(
      `[mail:dev] to=${mail.to} subject="${mail.subject}"\n${mail.text}`,
    );
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.mailFrom,
      to: [mail.to],
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(
      `Resend responded ${res.status}: ${(await res.text()).slice(0, 200)}`,
    );
  }
}

const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] ?? c,
  );

export function resetPasswordMail(
  displayName: string,
  link: string,
  minutes: number,
): Omit<Mail, "to"> {
  return {
    subject: "Reset your Chatter password",
    text: `Hi ${displayName},\n\nSomeone asked to reset the password for your Chatter account. Open this link within ${minutes} minutes to choose a new one:\n\n${link}\n\nIf this wasn't you, you can ignore this email; your password stays the same.`,
    html: `<p>Hi ${escapeHtml(displayName)},</p><p>Someone asked to reset the password for your Chatter account. This link works for ${minutes} minutes:</p><p><a href="${escapeHtml(link)}">Choose a new password</a></p><p>If this wasn't you, you can ignore this email; your password stays the same.</p>`,
  };
}

