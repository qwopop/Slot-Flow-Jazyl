import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Geologica, Onest } from "next/font/google";
import "../globals.css";
import { Footer } from "@/components/site/Footer";
import { Header } from "@/components/site/Header";
import { isLocale, locales, localeTags } from "@/i18n/config";
import { getDict } from "@/i18n";
import { pageMeta } from "@/lib/meta";

const onest = Onest({ subsets: ["latin", "cyrillic", "cyrillic-ext"], variable: "--font-onest", display: "swap" });
const geologica = Geologica({ subsets: ["latin", "cyrillic", "cyrillic-ext"], variable: "--font-geologica", display: "swap" });

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return pageMeta(lang, "");
}

export const viewport: Viewport = { themeColor: "#F6F7F9", width: "device-width", initialScale: 1 };

export default async function LocaleLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDict(lang);
  return (
    <html lang={localeTags[lang]} className={`${onest.variable} ${geologica.variable}`}>
      <body className="min-h-screen">
        <Header locale={lang} t={t} />
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <Footer locale={lang} t={t} />
      </body>
    </html>
  );
}
