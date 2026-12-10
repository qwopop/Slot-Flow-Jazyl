import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { isLocale } from "@/i18n/config";
import { getDict } from "@/i18n";

export const metadata: Metadata = { title: "SlotFlow", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function BotPage({ params }: PageProps<"/[lang]/bot/[token]">) {
  const { lang, token } = await params;
  if (!isLocale(lang) || !/^[A-Za-z0-9_-]{40,100}$/.test(token)) notFound();
  return <Dashboard token={token} locale={lang} t={getDict(lang)} />;
}
