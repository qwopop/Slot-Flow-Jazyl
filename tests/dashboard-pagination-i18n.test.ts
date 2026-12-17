import { describe, expect, it } from "vitest";
import { getDict } from "@/i18n";

describe("dashboard list retry translations", () => {
  it.each(["en", "kk", "ru"] as const)("provides retry and error copy for %s", (locale) => {
    const dict = getDict(locale);
    expect(dict.common.retry.trim()).not.toBe("");
    expect(dict.common.error.trim()).not.toBe("");

    const errorMessages = Object.values(dict.dash.errors);
    expect(errorMessages.length).toBeGreaterThan(0);
    for (const message of errorMessages) expect(message.trim()).not.toBe("");
  });
});
