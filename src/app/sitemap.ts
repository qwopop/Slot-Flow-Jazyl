import type { MetadataRoute } from "next";
import { ARTICLES } from "@/content/blog";
import { NICHES } from "@/content/niches";
import { locales, localeTags } from "@/i18n/config";
import { SITE } from "@/lib/site";

const PAGES = ["", "/create", "/for", "/learn", "/docs", "/docs/guide", "/blog", "/updates", "/voprosy", "/about", "/app", "/status", "/legal", "/terms", "/privacy", "/security"];

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [...PAGES, ...NICHES.map((n) => `/for/${n.slug}`), ...ARTICLES.map((a) => `/blog/${a.slug}`)];
  return paths.flatMap((path) =>
    locales.map((l) => ({
      url: `${SITE.url}/${l}${path}`,
      changeFrequency: "weekly" as const,
      priority: path === "" ? 1 : path.startsWith("/for/") ? 0.8 : 0.6,
      alternates: { languages: Object.fromEntries(locales.map((x) => [localeTags[x], `${SITE.url}/${x}${path}`])) },
    })),
  );
}
