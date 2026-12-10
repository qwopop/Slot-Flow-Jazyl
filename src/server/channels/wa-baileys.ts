/**
 * The only place that loads the WhatsApp Web library (@whiskeysockets/baileys, an optional dependency).
 * Loading it lazily means the rest of the app keeps working when it is not installed.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Baileys {
  makeWASocket: (config: Record<string, unknown>) => any;
  initAuthCreds: () => any;
  BufferJSON: { replacer: (k: string, v: unknown) => unknown; reviver: (k: string, v: unknown) => unknown };
  proto: any;
  DisconnectReason: Record<string, number>;
  makeCacheableSignalKeyStore: (store: any, logger: any) => any;
  fetchLatestBaileysVersion: () => Promise<{ version: [number, number, number] }>;
  downloadContentFromMessage: (content: any, type: string) => Promise<AsyncIterable<Buffer>>;
  normalizeMessageContent: (content: any) => any;
  Browsers: { macOS: (name: string) => [string, string, string] };
}

let cached: Promise<Baileys> | null = null;

export function loadBaileys(): Promise<Baileys> {
  cached ??= (async () => {
    let mod: any;
    try {
      mod = await import("@whiskeysockets/baileys");
    } catch {
      throw new Error("whatsapp_qr_library_missing: run `npm install` to install @whiskeysockets/baileys");
    }
    // CommonJS interop: depending on the loader the exports sit on the module or on its default export.
    const lib = typeof mod.default?.default === "function" || mod.default?.initAuthCreds ? mod.default : mod;
    const makeWASocket = typeof lib.default === "function" ? lib.default : lib.makeWASocket;
    if (typeof makeWASocket !== "function" || !lib.initAuthCreds || !lib.BufferJSON) throw new Error("whatsapp_qr_library_incompatible");
    return {
      makeWASocket,
      initAuthCreds: lib.initAuthCreds,
      BufferJSON: lib.BufferJSON,
      proto: lib.proto,
      DisconnectReason: lib.DisconnectReason,
      makeCacheableSignalKeyStore: lib.makeCacheableSignalKeyStore,
      fetchLatestBaileysVersion: lib.fetchLatestBaileysVersion,
      downloadContentFromMessage: lib.downloadContentFromMessage,
      normalizeMessageContent: lib.normalizeMessageContent,
      Browsers: lib.Browsers,
    };
  })();
  cached.catch(() => (cached = null));
  return cached;
}
