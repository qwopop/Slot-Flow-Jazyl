import { describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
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
    expect(html).toContain('class="sticky top-3 z-40 h-0');
    expect(html).toContain("rounded-full");
    expect(html).toContain('href="#main"');
  });

  it.each(["/ru/create", "/en/learn", "/kk/for/dentistry"])("keeps the white bar on %s", (p) => {
    path.current = p;
    const html = frame();
    expect(html).toContain('class="sticky top-0 z-40 border-b border-line bg-page"');
    expect(html).toContain("container-x");
  });
});
