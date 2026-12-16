import Link from "next/link";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Logo } from "./Logo";
import { NavLinks } from "./NavLinks";

export function Header({ locale, t }: { locale: Locale; t: Dict }) {
  const home = `/${locale}`;
  return (
    <header data-site-chrome className="sticky top-0 z-40 border-b border-line bg-page">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:shadow">
        {t.common.skipToContent}
      </a>
      <div className="container-x flex h-16 items-center gap-2 sm:gap-4">
        <Link href={home} aria-label={t.common.brand} className="shrink-0">
          <Logo />
        </Link>
        <NavLinks
          label={t.nav.menu}
          items={[
            { href: `${home}#features`, label: t.nav.features },
            { href: `${home}#niches`, label: t.nav.whoFor },
            { href: `${home}#faq`, label: t.nav.faq },
            { href: `${home}/learn`, label: t.nav.learn, route: true },
          ]}
        />
        <div className="ml-auto flex items-center gap-2">
          <Link href={`${home}/my-bots`} className="btn-ghost hidden sm:inline-flex">{t.common.myBots}</Link>
          <LanguageSwitcher locale={locale} label={t.common.language} />
          <Link href={`${home}/create`} className="btn-primary whitespace-nowrap px-3.5 text-xs sm:px-5 sm:text-sm">{t.common.createBot}</Link>
        </div>
      </div>
    </header>
  );
}
