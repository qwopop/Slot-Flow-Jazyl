import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/en/bot/", "/kk/bot/", "/ru/bot/", "/en/my-bots", "/kk/my-bots", "/ru/my-bots"] }],
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
