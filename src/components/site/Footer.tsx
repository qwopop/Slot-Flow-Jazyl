import Link from "next/link";
import { FEATURED_NICHES } from "@/content/niches";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n";
import { SITE } from "@/lib/site";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Logo } from "./Logo";

export function Footer({ locale, t }: { locale: Locale; t: Dict }) {
  const h = (p: string) => `/${locale}${p}`;
  const col = "space-y-2 text-sm text-muted";
  const head = "mb-3 text-sm font-medium text-ink";
  return (
    <footer data-site-chrome className="mt-24 border-t border-line bg-white">
      <div className="container-x grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-1">
          <Logo />
          <p className="mt-3 text-sm text-muted">{t.common.tagline}</p>
          <p className="mt-3 text-xs text-muted">{t.footer.madeIn}</p>
          <div className="mt-4">
            <LanguageSwitcher locale={locale} label={t.common.language} />
          </div>
        </div>
        <div>
          <p className={head}>{t.footer.product}</p>
          <ul className={col}>
            <li><a href={h("#features")} className="hover:text-ink">{t.footer.features}</a></li>
            <li><a href={h("#demo")} className="hover:text-ink">{t.footer.demo}</a></li>
            <li><a href={h("#chatgpt")} className="hover:text-ink">{t.footer.chatgpt}</a></li>
            <li><Link href={h("/my-bots")} className="hover:text-ink">{t.common.myBots}</Link></li>
            <li><Link href={h("/updates")} className="hover:text-ink">{t.footer.updates}</Link></li>
            <li><Link href={h("/app")} className="hover:text-ink">{t.footer.app}</Link></li>
            <li><Link href={h("/status")} className="hover:text-ink">{t.footer.status}</Link></li>
            <li><Link href={h("/about")} className="hover:text-ink">{t.footer.about}</Link></li>
          </ul>
        </div>
        <div>
          <p className={head}>{t.footer.niches}</p>
          <ul className={col}>
            {FEATURED_NICHES.map((n) => (
              <li key={n.slug}><Link href={h(`/for/${n.slug}`)} className="hover:text-ink">{n.name[locale]}</Link></li>
            ))}
            <li><Link href={h("/for")} className="font-semibold text-brand">{t.common.allNiches}</Link></li>
          </ul>
        </div>
        <div>
          <p className={head}>{t.footer.learning}</p>
          <ul className={col}>
            <li><Link href={h("/learn")} className="hover:text-ink">{t.footer.course}</Link></li>
            <li><Link href={h("/docs/guide")} className="hover:text-ink">{t.footer.guide}</Link></li>
            <li><Link href={h("/docs")} className="hover:text-ink">{t.footer.docs}</Link></li>
            <li><Link href={h("/blog")} className="hover:text-ink">{t.footer.blog}</Link></li>
            <li><Link href={h("/voprosy")} className="hover:text-ink">{t.footer.qa}</Link></li>
          </ul>
        </div>
        <div>
          <p className={head}>{t.footer.contacts}</p>
          <ul className={col}>
            <li><a href={SITE.telegram} target="_blank" rel="noopener noreferrer" className="hover:text-ink">Telegram</a></li>
            <li><a href={SITE.whatsapp} target="_blank" rel="noopener noreferrer" className="hover:text-ink">WhatsApp</a></li>
            <li><a href={SITE.instagram} target="_blank" rel="noopener noreferrer" className="hover:text-ink">Instagram</a></li>
            <li><a href={SITE.phoneHref} className="hover:text-ink">{SITE.phone}</a></li>
            {SITE.email && <li><a href={`mailto:${SITE.email}`} className="hover:text-ink">{SITE.email}</a></li>}
            {SITE.github && <li><a href={SITE.github} rel="noopener" className="hover:text-ink">GitHub</a></li>}
            <li className="pt-2 font-medium text-ink">{t.footer.legal}</li>
            <li><Link href={h("/terms")} className="hover:text-ink">{t.footer.terms}</Link></li>
            <li><Link href={h("/privacy")} className="hover:text-ink">{t.footer.privacy}</Link></li>
            <li><Link href={h("/security")} className="hover:text-ink">{t.footer.security}</Link></li>
            <li><Link href={h("/legal")} className="hover:text-ink">{t.footer.legalInfo}</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="container-x flex flex-col gap-2 py-6 text-xs text-muted sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} {SITE.company}. {t.footer.rights}</p>
          <p>{SITE.companyDetails || t.footer.companyFallback}</p>
          {/* "#top" scrolls to the start of the document without an element of that id (HTML spec);
              globals.css makes the scroll smooth. No script, so it works before hydration (#294). */}
          <a href="#top" className="font-medium text-ink hover:text-brand"><span aria-hidden="true">↑ </span>{t.footer.backToTop}</a>
        </div>
      </div>
    </footer>
  );
}
