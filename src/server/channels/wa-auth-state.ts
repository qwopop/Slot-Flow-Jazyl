import { decrypt, encrypt } from "../crypto";
import { sql } from "../db";
import { loadBaileys } from "./wa-baileys";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * WhatsApp session storage in Postgres (instead of the library's example of loose files), so a linked device
 * survives restarts and redeploys. Every value is encrypted with ENCRYPTION_KEY: the keys are as sensitive as a password.
 */
export async function loadDbAuthState(channelId: string) {
  const { initAuthCreds, BufferJSON, proto, makeCacheableSignalKeyStore } = await loadBaileys();
  const pack = (v: unknown) => encrypt(JSON.stringify(v, BufferJSON.replacer));
  const unpack = (s: string) => JSON.parse(decrypt(s), BufferJSON.reviver);

  const read = async (key: string) => {
    const [r] = await sql`SELECT value FROM wa_auth WHERE channel_id = ${channelId} AND key = ${key}`;
    return r ? unpack(r.value) : null;
  };
  const creds = (await read("creds")) ?? initAuthCreds();

  const rawKeys = {
    async get(type: string, ids: string[]) {
      const out: Record<string, any> = {};
      if (!ids.length) return out;
      const rows = await sql`SELECT key, value FROM wa_auth WHERE channel_id = ${channelId} AND key IN ${sql(ids.map((id) => `${type}-${id}`))}`;
      for (const r of rows) {
        let v = unpack(r.value);
        if (type === "app-state-sync-key" && v) v = proto.Message.AppStateSyncKeyData.fromObject(v);
        out[(r.key as string).slice(type.length + 1)] = v;
      }
      return out;
    },
    async set(data: Record<string, Record<string, any>>) {
      for (const [type, entries] of Object.entries(data)) {
        for (const [id, value] of Object.entries(entries)) {
          const key = `${type}-${id}`;
          if (value == null) await sql`DELETE FROM wa_auth WHERE channel_id = ${channelId} AND key = ${key}`;
          else await sql`INSERT INTO wa_auth (channel_id, key, value) VALUES (${channelId}, ${key}, ${pack(value)}) ON CONFLICT (channel_id, key) DO UPDATE SET value = EXCLUDED.value`;
        }
      }
    },
  };

  const noop = () => {};
  const quiet = { level: "silent", child: () => quiet, trace: noop, debug: noop, info: noop, warn: noop, error: noop, fatal: noop };
  return {
    state: { creds, keys: makeCacheableSignalKeyStore(rawKeys, quiet) },
    saveCreds: async () => {
      await sql`INSERT INTO wa_auth (channel_id, key, value) VALUES (${channelId}, 'creds', ${pack(creds)}) ON CONFLICT (channel_id, key) DO UPDATE SET value = EXCLUDED.value`;
    },
  };
}

/** Forget the linked device (used when it was unlinked or when starting over). */
export async function clearAuthState(channelId: string) {
  await sql`DELETE FROM wa_auth WHERE channel_id = ${channelId}`;
}
