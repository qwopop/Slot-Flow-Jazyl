import Link from "next/link";
import { notFound } from "next/navigation";
import { DemoWidget } from "@/components/landing/DemoWidget";
import { NICHES, nicheBySlug } from "@/content/niches";
import { locales } from "@/i18n/config";
import { fmt } from "@/i18n";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export function generateStaticParams() {
  return locales.flatMap((lang) => NICHES.map((n) => ({ lang, slug: n.slug })));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/for/[slug]">) {
  const { locale, t } = await pageLocale(params);
  const n = nicheBySlug((await params).slug);
  if (!n) return {};
  return pageMeta(locale, `/for/${n.slug}`, `${t.niche.eyebrow} ${n.name[locale].toLowerCase()}`, n.tagline?.[locale] || t.niche.genericTagline);
}

export default async function Page({ params }: PageProps<"/[lang]/for/[slug]">) {
  const { locale, t } = await pageLocale(params);
  const n = nicheBySlug((await params).slug);
  if (!n) notFound();
  const name = n.name[locale];
  const pains = n.pains?.[locale] || t.niche.genericPains;
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: t.niche.faq.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
  };
  return (
    <div className="container-x py-12">
      {/* nosemgrep: slotflow-no-raw-html -- JSON-LD built from our own data, "<" is escaped so it cannot close the tag */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd).replace(/</g, "\\u003c") }} />
      <div className="grid items-start gap-10 lg:grid-cols-2">
        <div>
          <p className="eyebrow mb-3">{t.niche.eyebrow}</p>
          <h1 className="h2">{name}</h1>
          <p className="mt-4 text-lg text-muted">{n.tagline?.[locale] || t.niche.genericTagline}</p>
          <Link href={`/${locale}/create`} className="btn-primary mt-8">{fmt(t.niche.cta, { niche: name.toLowerCase() })}</Link>
          <h2 className="mt-10 text-xl font-bold">{t.niche.pains}</h2>
          <ul className="mt-3 space-y-2">{pains.map((p) => <li key={p} className="card p-3 text-sm">✕ {p}</li>)}</ul>
          {n.services && (
            <>
              <h2 className="mt-10 text-xl font-bold">{t.niche.services}</h2>
              <div className="mt-3 flex flex-wrap gap-2">{n.services[locale].map((s) => <span key={s} className="chip">{s}</span>)}</div>
              <p className="mt-2 text-sm text-muted">{t.niche.servicesNote}</p>
            </>
          )}
        </div>
        <div id="demo">
          <h2 className="mb-3 text-xl font-bold">{t.niche.demoTitle}</h2>
          <DemoWidget locale={locale} t={t} preset={name} />
        </div>
      </div>
      <section className="mt-16 max-w-3xl">
        <h2 className="h2">{fmt(t.niche.faqTitle, { niche: name.toLowerCase() })}</h2>
        <div className="mt-6 space-y-3">
          {t.niche.faq.map((i) => (
            <details key={i.q} className="card p-4"><summary className="cursor-pointer font-semibold">{i.q}</summary><p className="mt-2 text-muted">{i.a}</p></details>
          ))}
        </div>
      </section>
    </div>
  );
}
