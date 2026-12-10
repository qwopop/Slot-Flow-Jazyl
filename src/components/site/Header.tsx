import Link from "next/link";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Logo } from "./Logo";

export function Header({ locale, t }: { locale: Locale; t: Dict }) {
  const home = `/${locale}`;
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-page/85 backdrop-blur">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:shadow">
        {t.common.skipToContent}
      </a>
      <div className="container-x flex h-16 items-center gap-4">
        <Link href={home} aria-label={t.common.brand} className="shrink-0">
          <Logo />
        </Link>
        <nav aria-label={t.nav.menu} className="ml-4 hidden items-center gap-5 text-sm font-medium text-muted md:flex">
          <a href={`${home}#features`} className="hover:text-ink">{t.nav.features}</a>
          <a href={`${home}#niches`} className="hover:text-ink">{t.nav.whoFor}</a>
          <a href={`${home}#faq`} className="hover:text-ink">{t.nav.faq}</a>
          <Link href={`${home}/learn`} className="hover:text-ink">{t.nav.learn}</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link href={`${home}/my-bots`} className="btn-ghost hidden sm:inline-flex">{t.common.myBots}</Link>
          <LanguageSwitcher locale={locale} label={t.common.language} />
          <Link href={`${home}/create`} className="btn-primary">{t.common.createBot}</Link>
        </div>
      </div>
    </header>
  );
}
