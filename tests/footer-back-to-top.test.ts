import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Footer } from "@/components/site/Footer";
import { getDict } from "@/i18n";
import { locales } from "@/i18n/config";

vi.mock("next/navigation", () => ({ usePathname: () => "/ru", useRouter: () => ({ push: () => {} }) }));

// #294 (duplicates #286, #287): a "Back to top" link in the site footer, which the landing page uses.
describe("footer: back to top link (#294)", () => {
  it.each(locales)("%s: the text exists and is not the English text in another language", (lang) => {
    const label = getDict(lang).footer.backToTop;
    expect(label.trim()).not.toBe("");
    if (lang !== "en") expect(label).not.toBe(getDict("en").footer.backToTop);
  });

  it.each(locales)("%s: the footer renders the link to the top of the page", (lang) => {
    const t = getDict(lang);
    const html = renderToStaticMarkup(createElement(Footer, { locale: lang, t }));
    const footer = html.match(/<footer[\s\S]*<\/footer>/)?.[0] ?? "";
    const link = footer.match(/<a href="#top"[^>]*>([\s\S]*?)<\/a>/);
    expect(link, "footer has an <a href=\"#top\">").not.toBeNull();
    expect(link?.[1].replace(/<span aria-hidden="true">[^<]*<\/span>/, "")).toBe(t.footer.backToTop);
  });
});
