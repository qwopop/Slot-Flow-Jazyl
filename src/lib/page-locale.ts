import { notFound } from "next/navigation";
import { isLocale, type Locale } from "@/i18n/config";
import { getDict } from "@/i18n";

/** Resolve the [lang] param or 404. */
export async function pageLocale(params: Promise<{ lang: string }>): Promise<{ locale: Locale; t: ReturnType<typeof getDict> }> {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return { locale: lang, t: getDict(lang) };
}
