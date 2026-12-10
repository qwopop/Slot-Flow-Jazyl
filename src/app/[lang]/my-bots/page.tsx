import { notFound } from "next/navigation";
import { MyBots } from "@/components/create/MyBots";
import { isLocale } from "@/i18n/config";
import { getDict } from "@/i18n";
import { pageMeta } from "@/lib/meta";

export async function generateMetadata({ params }: PageProps<"/[lang]/my-bots">) {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return pageMeta(lang, "/my-bots", getDict(lang).myBots.title, undefined, { noindex: true });
}

export default async function MyBotsPage({ params }: PageProps<"/[lang]/my-bots">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return <MyBots locale={lang} t={getDict(lang)} />;
}
