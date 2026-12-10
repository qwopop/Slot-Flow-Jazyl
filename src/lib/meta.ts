import type { Metadata } from "next";
import { locales, localeTags, type Locale } from "@/i18n/config";
import { getDict } from "@/i18n";
import { SITE } from "./site";

/** Per-page metadata with canonical URL, hreflang alternates, Open Graph and Twitter cards. */
export function pageMeta(locale: Locale, path: string, title?: string, description?: string, opts: { noindex?: boolean } = {}): Metadata {
  const t = getDict(locale);
  const fullTitle = title ? `${title} — SlotFlow` : t.meta.title;
  const desc = description || t.meta.description;
  const languages: Record<string, string> = {};
  for (const l of locales) languages[localeTags[l]] = `${SITE.url}/${l}${path}`;
  languages["x-default"] = `${SITE.url}/en${path}`;
  return {
    metadataBase: new URL(SITE.url),
    title: fullTitle,
    description: desc,
    alternates: { canonical: `${SITE.url}/${locale}${path}`, languages },
    openGraph: {
      title: fullTitle,
      description: desc,
      url: `${SITE.url}/${locale}${path}`,
      siteName: "SlotFlow",
      locale: localeTags[locale].replace("-", "_"),
      type: "website",
      images: [{ url: `${SITE.url}/${locale}/opengraph-image`, width: 1200, height: 630, alt: t.meta.ogAlt }],
    },
    twitter: { card: "summary_large_image", title: fullTitle, description: desc, images: [`${SITE.url}/${locale}/opengraph-image`] },
    robots: opts.noindex ? { index: false, follow: false } : undefined,
  };
}
