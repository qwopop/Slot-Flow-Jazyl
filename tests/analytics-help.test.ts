import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { kk } from "@/i18n/dictionaries/kk";
import { ru } from "@/i18n/dictionaries/ru";
import type { Dict } from "@/i18n";

// vi.mock is hoisted above top-level consts, so the state the mock reads lives in vi.hoisted().
const state = vi.hoisted(() => ({ t: null as unknown }));

vi.mock("@/components/dashboard/shared", async (orig) => {
  const real = await orig<typeof import("@/components/dashboard/shared")>();
  // The fixture always has data, so the tab never renders its loading state.
  const data = {
    days: 30,
    totals: {
      incoming: 12, bot: 10, followups: 2, night: 4, cost: 0.12, conversations: 5, leads: 3, bookings: 1, handoffs: 1,
      medianResponseSeconds: 40, avgResponseSeconds: 50, botMedianResponseSeconds: 180, botP90ResponseSeconds: 276,
    },
    nightReplies: { conversations: 2, answered: 1, share: 50 },
    perDay: [],
    leadsPerDay: [],
  };
  return { ...real, useDash: () => ({ t: state.t }), useLoad: () => ({ data }) };
});

const { AnalyticsTab } = await import("@/components/dashboard/AnalyticsTab");

const dicts: [string, Dict][] = [["en", en], ["kk", kk], ["ru", ru]];

/** Value of attribute `name` in an opening tag. */
function attr(tag: string, name: string) {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? m[1] : null;
}

describe("analytics tile help text (#281)", () => {
  it.each(dicts)("every tile has a title and an aria-describedby that points to non-empty help text (%s)", (_lang, t) => {
    state.t = t;
    const html = renderToStaticMarkup(createElement(AnalyticsTab));
    const tiles = [...html.matchAll(/<div[^>]*data-testid="analytics-tile"[^>]*>/g)].map((m) => m[0]);
    expect(tiles).toHaveLength(11);
    const ids = new Set<string>();
    for (const tag of tiles) {
      const title = attr(tag, "title");
      const ref = attr(tag, "aria-describedby");
      expect(title).toBeTruthy();
      expect(ref).toBeTruthy();
      ids.add(ref!);
      // useId output contains characters that break CSS selectors, so find the element by a plain string match.
      const start = html.indexOf(`id="${ref}"`);
      expect(start).toBeGreaterThan(-1);
      const text = html.slice(html.indexOf(">", start) + 1, html.indexOf("</div>", start));
      expect(text.trim().length).toBeGreaterThan(0);
      expect(text).toBe(title);
      expect(text).toContain("30");
      expect(text).not.toContain("{");
    }
    expect(ids.size).toBe(11);
    expect(html).toContain(t.dash.nav.settings);
  });

  it.each(dicts)("each raw help string has {n} exactly once, no other unknown placeholder, and fits 200 characters (%s)", (_lang, t) => {
    for (const [k, v] of Object.entries(t.dash.analytics.help)) {
      expect(v.match(/\{n\}/g), k).toHaveLength(1);
      for (const [, name] of v.matchAll(/\{(\w+)\}/g)) expect(["n", "tab"], k).toContain(name);
      expect(v.replace("{n}", "90").replace("{tab}", t.dash.nav.settings).length, k).toBeLessThanOrEqual(200);
      expect(v, k).not.toContain(". ");
    }
  });
});
