import { createHash, createHmac, randomBytes } from "node:crypto";
import { env } from "./env";

/**
 * CAPTCHA: Cloudflare Turnstile when TURNSTILE_SECRET_KEY is configured,
 * otherwise a built-in stateless proof-of-work challenge (hashcash-style).
 */
export const POW_BITS = 16;

function powKey() {
  return env.encryptionKey || "slotflow-dev-pow";
}

export function createPowChallenge(): { challenge: string; bits: number } {
  const ts = Date.now().toString(36);
  const rnd = randomBytes(6).toString("hex"); // unpredictable, so challenges cannot be guessed ahead of time
  const body = `${ts}.${rnd}`;
  const sig = createHmac("sha256", powKey()).update(body).digest("base64url").slice(0, 16);
  return { challenge: `${body}.${sig}`, bits: POW_BITS };
}

function leadingZeroBits(buf: Buffer): number {
  let bits = 0;
  for (const byte of buf) {
    if (byte === 0) {
      bits += 8;
      continue;
    }
    bits += Math.clz32(byte) - 24;
    break;
  }
  return bits;
}

export function verifyPow(solution: string): boolean {
  const parts = solution.split(".");
  if (parts.length !== 4) return false;
  const [ts, rnd, sig, nonce] = parts;
  const body = `${ts}.${rnd}`;
  const expected = createHmac("sha256", powKey()).update(body).digest("base64url").slice(0, 16);
  if (expected !== sig) return false;
  const age = Date.now() - parseInt(ts, 36);
  if (!(age >= 0 && age < 10 * 60 * 1000)) return false;
  const hash = createHash("sha256").update(`${body}.${sig}.${nonce}`).digest();
  return leadingZeroBits(hash) >= POW_BITS;
}

export async function verifyCaptcha(token: string | undefined | null, ip: string): Promise<boolean> {
  if (!token) return false;
  if (env.turnstileSecret) {
    if (token.startsWith("pow:")) return false;
    try {
      const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret: env.turnstileSecret, response: token, remoteip: ip }),
      });
      const data = (await res.json()) as { success?: boolean };
      return !!data.success;
    } catch {
      return false;
    }
  }
  if (!token.startsWith("pow:")) return false;
  return verifyPow(token.slice(4));
}
