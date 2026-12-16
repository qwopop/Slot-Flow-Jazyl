import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Landing from "@/app/[lang]/page";
import { NightHero } from "@/components/landing/NightHero";
import { PHONE_WINDOWS, WINDOWS_OFF } from "@/components/landing/night-sky";
import { HeaderFrame } from "@/components/site/HeaderFrame";
import { getDict } from "@/i18n";
import { locales } from "@/i18n/config";

const path = vi.hoisted(() => ({ current: "/ru" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.current }));

const hero = (lang: (typeof locales)[number]) => renderToStaticMarkup(createElement(NightHero, { t: getDict(lang), createHref: `/${lang}/create` }));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("landing hero: the night skyline (#257)", () => {
  it.each(locales)("%s: the headline, subtitle, both buttons and three conversations", (lang) => {
    const t = getDict(lang);
    const html = hero(lang);
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "";
    expect(text(h1)).toContain(t.hero.title);
    expect(text(h1)).toContain(t.hero.titleAccent);
    expect(html).toContain(t.hero.subtitle);
    expect(html).toContain(`href="/${lang}/create"`);
    expect(html).toContain('href="#demo"');
    expect(t.hero.chats).toHaveLength(3);
    for (const c of t.hero.chats) {
      expect(html).toContain(`lang="${c.lang}"`);
      expect(html).toContain(c.q);
      expect(html).toContain(c.a);
    }
  });

  it("each page shows conversations in more than one language, and the centre one is visible on phones", () => {
    for (const lang of locales) {
      const chats = getDict(lang).hero.chats;
      expect(new Set(chats.map((c) => c.lang)).size).toBeGreaterThan(1);
      expect(chats.every((c) => (locales as readonly string[]).includes(c.lang))).toBe(true);
    }
    const groups = [...hero("en").matchAll(/<div lang="\w+" class="([^"]+)"/g)].map((m) => m[1]);
    expect(groups).toHaveLength(3);
    expect(groups[1]).not.toContain("hidden");
    expect(groups[0]).toContain("hidden min-[861px]:flex");
  });

  it("the artwork is decorative, ships with the site and stays inside the picture", () => {
    const html = hero("en");
    expect(html).toMatch(/<div class="sf-stage" aria-hidden="true">/);
    for (const src of [...html.matchAll(/src="(\/hero\/[^"]+)"/g)].map((m) => m[1])) {
      expect(existsSync(join(process.cwd(), "public", src))).toBe(true);
    }
    for (const [x, y, w, h] of [...WINDOWS_OFF, ...PHONE_WINDOWS]) {
      expect(x).toBeGreaterThan(0);
      expect(y).toBeGreaterThan(0);
      expect(x + w).toBeLessThan(768);
      expect(y + h).toBeLessThan(512);
    }
    // The windows go dark, in order, while the sky turns to night (sunset fades 2.8 s → 6.0 s).
    const delays = WINDOWS_OFF.map(([, , , , d]) => d);
    expect(delays.every((d) => d >= 3 && d <= 6.2)).toBe(true);
    expect([...delays].sort((a, b) => a - b)).toEqual(delays);
  });

  it("the landing page opens with the new hero and no longer the old chat preview", async () => {
    const t = getDict("ru");
    const html = renderToStaticMarkup((await Landing({ params: Promise.resolve({ lang: "ru" }) } as never)) as ReactElement);
    expect(html.indexOf('class="sf-hero')).toBeGreaterThan(-1);
    expect(html.indexOf('class="sf-hero')).toBeLessThan(html.indexOf('id="demo"'));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(text(html)).toContain(`${t.hero.title} ${t.hero.titleAccent}`);
    expect(html).not.toContain("/niches/dentistry.jpg\" alt=\"\" width=\"614\" height=\"454\" fetchPriority");
  });
});

describe("header frame (#257)", () => {
  const frame = () => renderToStaticMarkup(createElement(HeaderFrame, { skipLink: createElement("a", { href: "#main" }, "skip") } as Parameters<typeof HeaderFrame>[0], "menu"));

  it.each(["/ru", "/en/", "/kk"])("floats over the hero on the home page %s", (p) => {
    path.current = p;
    const html = frame();
    expect(html).toContain('class="sticky top-5 z-40 h-0');
    expect(html).toContain("rounded-full");
    expect(html).toContain('href="#main"');
  });

  it("is slightly see-through on the home page and its grey links stay readable over the darkest sky (#261)", () => {
    path.current = "/en";
    const html = frame();
    const alpha = Number(html.match(/bg-white\/(\d+)/)?.[1]) / 100;
    expect(alpha).toBeGreaterThan(0.8);
    expect(alpha).toBeLessThan(0.92);
    expect(html).toContain("backdrop-blur-[6px]");
    // Worst case: the bar over the hero's darkest colour. The menu links use --color-muted.
    const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const muted = hex(readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8").match(/--color-muted:\s*(#[0-9a-f]{6})/i)![1]);
    const sky = hex(readFileSync(join(process.cwd(), "src/components/landing/NightHero.tsx"), "utf8").match(/sf-hero [^"]*bg-\[(#[0-9A-Fa-f]{6})\]/)![1]);
    const bar = sky.map((c) => alpha * 255 + (1 - alpha) * c);
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    expect((lum(bar) + 0.05) / (lum(muted) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["/ru/create", "/en/learn", "/kk/for/dentistry"])("keeps the white bar on %s", (p) => {
    path.current = p;
    const html = frame();
    expect(html).toContain('class="sticky top-0 z-40 border-b border-line bg-page"');
    expect(html).toContain("container-x");
  });
});

describe("below the first screen: the page as it was before the landing redesign (#259)", () => {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

  it.each(locales)("%s: the three icon cards, then the night counter, then the live demo; no 24-hour bar", async (lang) => {
    const t = getDict(lang);
    const html = renderToStaticMarkup((await Landing({ params: Promise.resolve({ lang }) } as never)) as ReactElement);
    const heroEnd = html.indexOf("</section>", html.indexOf('class="sf-hero'));
    expect(heroEnd).toBeGreaterThan(-1);
    expect(t.hero.strip).toHaveLength(3);
    const cards = t.hero.strip.map((s) => html.indexOf(`>${esc(s.title)}<`, heroEnd));
    expect(cards.every((i) => i > heroEnd)).toBe(true);
    expect([...cards].sort((a, b) => a - b)).toEqual(cards);
    const counter = html.indexOf(`>${esc(t.counters.title)}<`, heroEnd);
    expect(counter).toBeGreaterThan(cards[2]);
    expect(html.indexOf('id="demo"')).toBeGreaterThan(counter);
    expect(html).not.toContain("sf-hour");
    expect("hours" in t.hero).toBe(false);
  });

  it("the final call to action shows the dashboard preview again", async () => {
    const t = getDict("en");
    const html = renderToStaticMarkup((await Landing({ params: Promise.resolve({ lang: "en" }) } as never)) as ReactElement);
    expect(html).toContain(`role="img" aria-label="${esc(t.finalCta.screenshotAlt)}"`);
    expect(html).toContain(esc(t.hero.chatPreviewBot));
  });
});

describe("the first screen is a rounded card inset from the window (#263)", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  // The base rule and the phone rule for .sf-hero, in that order.
  const rules = [...css.matchAll(/\.sf-hero \{([^}]*)\}/g)].map((m) => m[1]);
  const px = (rule: string, prop: string) => rule.match(new RegExp(`${prop}:\\s*([^;]+);`))?.[1].trim() ?? "";

  it("desktop and phone both get an inset, moderately rounded card that still fits the window", () => {
    expect(rules).toHaveLength(2);
    for (const [rule, inset, radius] of [[rules[0], 12, 24], [rules[1], 8, 18]] as const) {
      expect(px(rule, "margin")).toBe(`${inset}px ${inset}px 0`);
      expect(px(rule, "border-radius")).toBe(`${radius}px`);
      expect(px(rule, "clip-path")).toBe(`inset(0 round ${radius}px)`);
      // The card's height leaves the same gap at the bottom as at the top, so all four corners show on load.
      expect(rule).toContain(`height: calc(100svh - ${2 * inset}px);`);
    }
    expect(css).toMatch(/@media \(max-width: 639px\) \{\s*\.sf-hero \{/);
  });

  it("the floating header sits inside the card's top edge, 12 px in on both sizes", () => {
    path.current = "/ru";
    const html = renderToStaticMarkup(createElement(HeaderFrame, { skipLink: null } as Parameters<typeof HeaderFrame>[0], "menu"));
    // top-5 = 20 px (8 px inset + 12 px) on phones, sm:top-6 = 24 px (12 px inset + 12 px) from 640 px up.
    expect(html).toContain("sticky top-5 z-40 h-0 px-4 sm:top-6 sm:px-6");
  });
});
