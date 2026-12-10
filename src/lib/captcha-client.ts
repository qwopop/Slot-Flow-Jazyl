"use client";

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, opts: Record<string, unknown>) => string; remove: (id: string) => void };
  }
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

function zeroBits(h: Uint8Array) {
  let bits = 0;
  for (const b of h) {
    if (b === 0) {
      bits += 8;
      continue;
    }
    bits += Math.clz32(b) - 24;
    break;
  }
  return bits;
}

async function solvePow(challenge: string, bits: number): Promise<string> {
  for (let nonce = 0; ; nonce++) {
    if (zeroBits(await sha256(`${challenge}.${nonce}`)) >= bits) return `pow:${challenge}.${nonce}`;
    if (nonce % 2000 === 0) await new Promise((r) => setTimeout(r, 0));
  }
}

function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("turnstile_load_failed"));
    document.head.appendChild(s);
  });
}

/**
 * Get a CAPTCHA token: Cloudflare Turnstile if the server is configured for it
 * (rendered into `container`), otherwise a proof-of-work solved in the browser.
 */
export async function getCaptchaToken(container?: HTMLElement | null): Promise<string> {
  const cfg = await (await fetch("/api/captcha", { cache: "no-store" })).json();
  if (cfg.kind === "turnstile") {
    await loadTurnstile();
    const host = container ?? document.body;
    return new Promise((resolve, reject) => {
      const el = document.createElement("div");
      host.appendChild(el);
      window.turnstile!.render(el, {
        sitekey: cfg.siteKey,
        callback: (token: string) => resolve(token),
        "error-callback": () => reject(new Error("captcha_failed")),
      });
    });
  }
  return solvePow(cfg.challenge, cfg.bits);
}
