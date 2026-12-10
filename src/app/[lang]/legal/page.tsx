import Link from "next/link";
import { PageHead } from "@/components/content/DocView";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";
import { SITE } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/legal">) {
  const { locale, t } = await pageLocale(params);
  return pageMeta(locale, "/legal", t.pages.legal.title, t.pages.legal.subtitle);
}

export default async function Page({ params }: PageProps<"/[lang]/legal">) {
  const { locale, t } = await pageLocale(params);
  return (
    <div className="container-x py-12">
      <PageHead title={t.pages.legal.title} intro={t.pages.legal.subtitle} />
      <div className="card max-w-3xl p-5 text-sm">
        <p className="font-semibold">{SITE.company}</p>
        <p className="mt-1 whitespace-pre-line text-muted">{SITE.companyDetails || t.footer.companyFallback}</p>
      </div>
      <ul className="mt-6 grid max-w-3xl gap-3 sm:grid-cols-3">
        <li><Link href={`/${locale}/terms`} className="card block p-4 font-semibold hover:border-brand">{t.footer.terms}</Link></li>
        <li><Link href={`/${locale}/privacy`} className="card block p-4 font-semibold hover:border-brand">{t.footer.privacy}</Link></li>
        <li><Link href={`/${locale}/security`} className="card block p-4 font-semibold hover:border-brand">{t.footer.security}</Link></li>
      </ul>
    </div>
  );
}
