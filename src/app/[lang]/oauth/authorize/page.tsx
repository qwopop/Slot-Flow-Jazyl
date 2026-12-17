import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OAuthConsent } from "@/components/oauth/OAuthConsent";
import { isLocale } from "@/i18n/config";
import { getDict } from "@/i18n";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** OAuth consent page of the MCP connector (#357); /oauth/authorize redirects here with the locale. */
export default async function OAuthAuthorizePage({ params, searchParams }: PageProps<"/[lang]/oauth/authorize">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const raw = await searchParams;
  const query = Object.fromEntries(Object.entries(raw).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  return (
    <div className="container-x py-10">
      <OAuthConsent t={getDict(lang)} query={query} />
    </div>
  );
}
