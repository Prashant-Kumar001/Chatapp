import { SERVER_URL } from "./env";
import { getToken } from "./session";
import type { UploadResult } from "./types";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface UploadHandle {
  promise: Promise<UploadResult>;
  abort: () => void;
}

/** XHR rather than fetch so we can report upload progress. */
export function uploadFile(
  file: File,
  onProgress: (fraction: number) => void,
  /** Send as a voice note (verified audio only) of this many seconds. */
  voiceSeconds?: number,
): UploadHandle {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<UploadResult>((resolve, reject) => {
    xhr.open(
      "POST",
      `${SERVER_URL}/api/uploads${voiceSeconds === undefined ? "" : "/voice"}`,
    );
    const token = getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error body */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as UploadResult);
      else
        reject(
          new Error(
            (data as { message?: string } | null)?.message ?? "Upload failed",
          ),
        );
    };
    xhr.onerror = () =>
      reject(
        new Error(
          "Can't reach the server. Check your connection and try again.",
        ),
      );
    xhr.onabort = () => reject(new Error("Upload cancelled"));
    const body = new FormData();
    body.append("file", file);
    if (voiceSeconds !== undefined)
      body.append("duration", String(Math.round(voiceSeconds)));
    xhr.send(body);
  });
  return { promise, abort: () => xhr.abort() };
}

const CLOUDINARY_URL =
  /^(https:\/\/res\.cloudinary\.com\/[^/]+\/(image|raw)\/upload\/)(.*)$/;

/** Attachment URLs are either absolute (Cloudinary) or relative to this app's API (local-disk uploads). */
export const assetUrl = (url: string) =>
  /^https?:\/\//i.test(url) ? url : `${SERVER_URL}${url}`;

/** A resized, auto-format copy for display. Cloudinary does the work on the fly; other URLs are returned as is. */
export function previewUrl(url: string, width: number) {
  const m = CLOUDINARY_URL.exec(url);
  if (!m || m[2] !== "image") return assetUrl(url);
  return `${m[1]}f_auto,q_auto,w_${width},c_limit/${m[3]}`;
}

/** Link that downloads the original file under its real name (Cloudinary's fl_attachment flag). */
export function downloadUrl(att: { url: string; name: string }) {
  const m = CLOUDINARY_URL.exec(att.url);
  if (!m) return assetUrl(att.url);
  const base = att.name
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return `${m[1]}${base ? `fl_attachment:${base}` : "fl_attachment"}/${m[3]}`;
}
