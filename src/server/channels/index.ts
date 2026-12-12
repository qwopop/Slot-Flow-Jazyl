import { decrypt } from "../crypto";
import { sql } from "../db";
import { emailAdapter } from "./email";
import * as telegram from "./telegram";
import { instagramAdapter, messengerAdapter } from "./meta-messaging";
import { viberAdapter } from "./viber";
import { whatsappAdapter } from "./whatsapp";
import { whatsappQrAdapter } from "./whatsapp-qr";
import type { ChannelAdapter, ChannelRow, ChannelType } from "./types";

const telegramAdapter: ChannelAdapter = {
  async sendText(ch, chatId, text) {
    const id = await telegram.sendMessage(decrypt(ch.credentials_enc!), chatId, text);
    return id ? String(id) : undefined;
  },
  async sendTyping(ch, chatId) {
    await telegram.sendTyping(decrypt(ch.credentials_enc!), chatId);
  },
  async downloadMedia(ch, ref) {
    return telegram.downloadFile(decrypt(ch.credentials_enc!), ref);
  },
};

/** Test chat, landing demo and the website widget: replies are only stored in the database and read by the UI (the widget polls). */
const localAdapter: ChannelAdapter = {
  async sendText() {
    return undefined;
  },
  async sendTyping() {},
  async downloadMedia() {
    throw new Error("no_media_in_test_channel");
  },
};

const overrides = new Map<ChannelType, ChannelAdapter>();

/** Tests can replace an adapter (e.g. capture outgoing Telegram messages). */
export function setAdapterOverride(type: ChannelType, adapter: ChannelAdapter | null) {
  if (adapter) overrides.set(type, adapter);
  else overrides.delete(type);
}

export function adapterFor(type: ChannelType): ChannelAdapter {
  const o = overrides.get(type);
  if (o) return o;
  if (type === "telegram") return telegramAdapter;
  if (type === "email") return emailAdapter;
  if (type === "whatsapp") return whatsappAdapter;
  if (type === "whatsapp_qr") return whatsappQrAdapter;
  if (type === "messenger") return messengerAdapter;
  if (type === "instagram") return instagramAdapter;
  if (type === "viber") return viberAdapter;
  if (type === "test" || type === "demo" || type === "web") return localAdapter;
  throw new Error(`channel_not_supported:${type}`);
}

export async function getChannel(id: string): Promise<ChannelRow | null> {
  const [c] = await sql`SELECT * FROM channels WHERE id = ${id}`;
  return (c as unknown as ChannelRow) ?? null;
}

export type { ChannelRow } from "./types";
