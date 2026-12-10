/** Telegram Bot API client + update normalizer. */
import { resilientFetch } from "../resilience";
import type { InboundMessage } from "./types";

const API = process.env.TELEGRAM_API_BASE || "https://api.telegram.org";

export class TelegramError extends Error {
  constructor(public code: number, message: string) {
    super(message);
  }
}

export async function tg<T = unknown>(token: string, method: string, body?: Record<string, unknown>): Promise<T> {
  // Reading calls can be repeated after a timeout; sending a message cannot (it could arrive twice).
  const readOnly = /^(getMe|getUpdates|getWebhookInfo|getFile|setWebhook|deleteWebhook)$/.test(method);
  const res = await resilientFetch((u, i) => fetch(u, i), `${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  }, { idempotent: readOnly, key: new URL(API).host });
  const data = (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as { ok: boolean; result?: T; description?: string; error_code?: number };
  if (!data.ok) throw new TelegramError(data.error_code ?? res.status, data.description || "telegram_error");
  return data.result as T;
}

export function isValidBotToken(token: string) {
  return /^\d{5,15}:[A-Za-z0-9_-]{30,50}$/.test(token.trim());
}

export async function getMe(token: string) {
  return tg<{ id: number; username: string; first_name: string }>(token, "getMe");
}

export async function setWebhook(token: string, url: string, secret: string) {
  return tg(token, "setWebhook", {
    url,
    secret_token: secret,
    allowed_updates: ["message", "edited_message"],
    drop_pending_updates: false,
  });
}

export async function getUpdates(token: string, offset: number | undefined, limit = 50) {
  return tg<TgUpdate[] & { update_id?: number }[]>(token, "getUpdates", { offset, limit, timeout: 0, allowed_updates: ["message", "edited_message"] }) as Promise<(TgUpdate & { update_id: number })[]>;
}

export async function deleteWebhook(token: string) {
  return tg(token, "deleteWebhook", {});
}

/** Split long texts at Telegram's 4096-char limit. */
export function splitMessage(text: string, max = 4000): string[] {
  if (text.length <= max) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < max / 2) cut = rest.lastIndexOf(" ", max);
    if (cut < max / 2) cut = max;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

export async function sendMessage(token: string, chatId: string, text: string) {
  let lastId: number | undefined;
  for (const part of splitMessage(text)) {
    const r = await tg<{ message_id: number }>(token, "sendMessage", { chat_id: chatId, text: part, disable_web_page_preview: true });
    lastId = r.message_id;
  }
  return lastId;
}

export async function sendTyping(token: string, chatId: string) {
  try {
    await tg(token, "sendChatAction", { chat_id: chatId, action: "typing" });
  } catch {
    /* non-critical */
  }
}

export async function downloadFile(token: string, fileId: string, maxBytes = 20 * 1024 * 1024) {
  const f = await tg<{ file_path: string; file_size?: number }>(token, "getFile", { file_id: fileId });
  if (f.file_size && f.file_size > maxBytes) throw new Error("file_too_large");
  const res = await fetch(`${API}/file/bot${token}/${f.file_path}`);
  if (!res.ok) throw new Error(`telegram_file_${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return { buf, filename: f.file_path.split("/").pop() || "file" };
}

interface TgUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}
interface TgMessage {
  message_id: number;
  date: number;
  chat: { id: number; type: string };
  from?: TgUser;
  text?: string;
  caption?: string;
  voice?: { file_id: string; mime_type?: string; duration?: number };
  audio?: { file_id: string; mime_type?: string; file_name?: string };
  video_note?: { file_id: string };
  photo?: { file_id: string; width: number }[];
  document?: { file_id: string; mime_type?: string; file_name?: string };
  contact?: { phone_number: string; first_name?: string };
  sticker?: { emoji?: string };
}
export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  edited_message?: TgMessage;
}

/** Normalize a Telegram update into the common inbound message shape. Returns null for unsupported updates. */
export function normalizeTelegramUpdate(update: TgUpdate): Omit<InboundMessage, "projectId" | "channelId"> | null {
  const m = update.message;
  if (!m || m.chat.type !== "private" || !m.from) return null;
  const name = [m.from.first_name, m.from.last_name].filter(Boolean).join(" ") || undefined;
  const base = {
    channel: "telegram" as const,
    customerExternalId: String(m.chat.id),
    customerName: name,
    customerUsername: m.from.username,
    externalMessageId: String(m.message_id),
    timestamp: new Date(m.date * 1000),
  };
  if (m.text) {
    if (m.text === "/start") return { ...base, type: "text", content: "/start" };
    return { ...base, type: "text", content: m.text };
  }
  if (m.voice || m.audio || m.video_note) {
    const f = m.voice ?? m.audio ?? m.video_note!;
    return { ...base, type: "voice", content: m.caption ?? "", mediaRef: f.file_id, mediaMime: (f as { mime_type?: string }).mime_type || "audio/ogg" };
  }
  if (m.photo?.length) {
    const largest = [...m.photo].sort((a, b) => b.width - a.width)[0];
    return { ...base, type: "image", content: m.caption ?? "", mediaRef: largest.file_id, mediaMime: "image/jpeg" };
  }
  if (m.document) {
    return { ...base, type: "file", content: m.caption ?? "", mediaRef: m.document.file_id, mediaMime: m.document.mime_type || "application/octet-stream", mediaName: m.document.file_name };
  }
  if (m.contact) {
    return { ...base, type: "contact", content: `${m.contact.first_name ?? ""} ${m.contact.phone_number}`.trim(), phone: m.contact.phone_number };
  }
  if (m.sticker) return { ...base, type: "text", content: m.sticker.emoji || "👍" };
  return null;
}
