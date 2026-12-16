import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { HideSiteChrome } from "@/components/site/HideSiteChrome";
import { isLocale } from "@/i18n/config";
import { getDict } from "@/i18n";
import { brandingForToken } from "@/server/branding";

const TOKEN_RE = /^[A-Za-z0-9_-]{40,100}$/;
const base: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export async function generateMetadata({ params }: PageProps<"/[lang]/bot/[token]">): Promise<Metadata> {
  const { token } = await params;
  // Agency white-label bots (#216) show the business name in the tab instead of SlotFlow.
  const b = TOKEN_RE.test(token) ? await brandingForToken(token) : null;
  return { ...base, title: b?.hidden ? { absolute: b.name } : "SlotFlow" };
}

export default async function BotPage({ params }: PageProps<"/[lang]/bot/[token]">) {
  const { lang, token } = await params;
  if (!isLocale(lang) || !TOKEN_RE.test(token)) notFound();
  const b = await brandingForToken(token);
  return (
    <>
      {b?.hidden && <HideSiteChrome />}
      <Dashboard token={token} locale={lang} t={getDict(lang)} />
    </>
  );
}
