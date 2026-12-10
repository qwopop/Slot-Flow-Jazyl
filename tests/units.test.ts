import { describe, expect, it } from "vitest";
import { createPowChallenge, verifyPow, POW_BITS } from "@/server/captcha";
import { decrypt, encrypt, generateAdminToken, hashToken, isWellFormedToken } from "@/server/crypto";
import { normalizeTelegramUpdate, splitMessage } from "@/server/channels/telegram";
import { detectLanguage } from "@/server/lang";
import { nextAllowedTime } from "@/server/engine/followups";
import { renderNotification } from "@/server/engine/notify";
import { isPrivateAddress } from "@/server/safe-fetch";
import { inLocalRange, isNight, zonedParts, zonedToUtc } from "@/server/time";
import { negotiateLocale } from "@/i18n/config";
import { detectNiche } from "@/content/niches";
import { generateFromTemplate } from "@/server/engine/generate";
import { createHash } from "node:crypto";

describe("language detection", () => {
  it.each([
    ["Сколько стоит чистка?", "ru"],
    ["Сәлеметсіз бе! Бағасы қанша?", "kk"],
    ["Салем, канша турады?", "kk"],
    ["How much is a haircut?", "en"],
    ["Здравствуйте", "ru"],
    ["Тіс тазалау", "kk"],
  ])("%s -> %s", (text, lang) => {
    expect(detectLanguage(text)).toBe(lang);
  });
});

describe("admin tokens and encryption", () => {
  it("generates long random tokens and stores only hashes", () => {
    const t = generateAdminToken();
    expect(t.length).toBeGreaterThanOrEqual(43); // 32 bytes base64url
    expect(isWellFormedToken(t)).toBe(true);
    expect(hashToken(t)).not.toContain(t);
    expect(hashToken(t)).toHaveLength(64);
    expect(generateAdminToken()).not.toBe(t);
  });
  it("encrypts and decrypts with AES-GCM", () => {
    const c = encrypt("secret-bot-token");
    expect(c).not.toContain("secret");
    expect(decrypt(c)).toBe("secret-bot-token");
    expect(() => decrypt(c.slice(0, -2) + "AA")).toThrow();
  });
});

describe("proof-of-work captcha", () => {
  it("accepts a solved challenge and rejects a wrong one", () => {
    const { challenge } = createPowChallenge();
    let nonce = 0;
    for (;;) {
      const h = createHash("sha256").update(`${challenge}.${nonce}`).digest();
      let bits = 0;
      for (const b of h) {
        if (b === 0) { bits += 8; continue; }
        bits += Math.clz32(b) - 24;
        break;
      }
      if (bits >= POW_BITS) break;
      nonce++;
    }
    expect(verifyPow(`${challenge}.${nonce}`)).toBe(true);
    expect(verifyPow(`${challenge}.${nonce + 1}x`)).toBe(false);
    expect(verifyPow(`1.2.3.4`)).toBe(false);
  });
});

describe("time zones", () => {
  it("converts Almaty wall-clock time to UTC", () => {
    const d = zonedToUtc(2026, 12, 10, 9, 0, "Asia/Almaty");
    const z = zonedParts(d, "Asia/Almaty");
    expect([z.hour, z.minute, z.day]).toEqual([9, 0, 10]);
  });
  it("detects night and quiet hours across midnight", () => {
    const night = zonedToUtc(2026, 12, 10, 23, 30, "Asia/Almaty");
    const day = zonedToUtc(2026, 12, 10, 13, 0, "Asia/Almaty");
    expect(isNight(night, "Asia/Almaty")).toBe(true);
    expect(isNight(day, "Asia/Almaty")).toBe(false);
    expect(inLocalRange(night, "Asia/Almaty", "21:00", "09:00")).toBe(true);
    const next = nextAllowedTime(night, "Asia/Almaty", "21:00", "09:00");
    const z = zonedParts(next, "Asia/Almaty");
    expect([z.day, z.hour]).toEqual([11, 9]);
  });
});

describe("telegram", () => {
  it("normalizes text, voice, photo and contact updates", () => {
    const base = { message_id: 1, date: 1, chat: { id: 5, type: "private" }, from: { id: 5, first_name: "A" } };
    expect(normalizeTelegramUpdate({ update_id: 1, message: { ...base, text: "hi" } })?.type).toBe("text");
    expect(normalizeTelegramUpdate({ update_id: 1, message: { ...base, voice: { file_id: "v" } } })?.type).toBe("voice");
    expect(normalizeTelegramUpdate({ update_id: 1, message: { ...base, photo: [{ file_id: "s", width: 1 }, { file_id: "l", width: 9 }] } })?.mediaRef).toBe("l");
    expect(normalizeTelegramUpdate({ update_id: 1, message: { ...base, contact: { phone_number: "+7701" } } })?.phone).toBe("+7701");
    expect(normalizeTelegramUpdate({ update_id: 1, message: { ...base, chat: { id: -1, type: "group" }, text: "x" } })).toBeNull();
  });
  it("splits long messages", () => {
    expect(splitMessage("a ".repeat(5000)).every((p) => p.length <= 4000)).toBe(true);
  });
});

describe("misc", () => {
  it("negotiates the UI locale from Accept-Language with English fallback", () => {
    expect(negotiateLocale("ru-RU,ru;q=0.9,en;q=0.8")).toBe("ru");
    expect(negotiateLocale("kk-KZ,kk;q=0.9")).toBe("kk");
    expect(negotiateLocale("de-DE,de;q=0.9")).toBe("en");
    expect(negotiateLocale(null)).toBe("en");
  });
  it("blocks private network addresses for owner-supplied URLs", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.20.0.1", "169.254.169.254", "::1", "fd00::1"]) expect(isPrivateAddress(ip)).toBe(true);
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
  });
  it("renders notifications in the owner's language", () => {
    expect(renderNotification("lead", "kk", { project: "X", name: "A", phone: "1", request: "r", link: "l" })).toMatch(/Жаңа өтінім/);
    expect(renderNotification("lead", "ru", { project: "X", phone: "1" })).toMatch(/Новая заявка/);
  });
  it("detects the niche and generates a bot without inventing prices", () => {
    expect(detectNiche("Стоматология в Алматы")?.slug).toBe("dentistry");
    expect(detectNiche("barbershop in Astana")?.slug).toBe("beauty-salons");
    const g = generateFromTemplate("«Smile» dental clinic in Almaty", "en");
    expect(g.name).toBe("Smile");
    expect(g.niche).toBe("dentistry");
    expect(g.priceItems.length).toBeGreaterThan(0);
    expect(g.priceItems.every((i) => i.price === "")).toBe(true);
  });
});
