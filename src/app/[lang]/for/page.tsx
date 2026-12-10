import Link from "next/link";
import { PageHead } from "@/components/content/DocView";
import { NICHES } from "@/content/niches";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/for">) {
  const { locale, t } = await pageLocale(params);
  return pageMeta(locale, "/for", t.niche.allTitle, t.niche.allSubtitle);
}

export default async function Page({ params }: PageProps<"/[lang]/for">) {
  const { locale, t } = await pageLocale(params);
  return (
    <div className="container-x py-12">
      <PageHead title={t.niche.allTitle} intro={t.niche.allSubtitle} />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {NICHES.map((n) => (
          <li key={n.slug}>
            <Link href={`/${locale}/for/${n.slug}`} className={`card block h-full p-4 transition hover:border-brand ${n.featured ? "font-semibold" : ""}`}>{n.name[locale]}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
