import { PageHead } from "@/components/content/DocView";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/voprosy">) {
  const { locale, t } = await pageLocale(params);
  return pageMeta(locale, "/voprosy", t.pages.qa.title, t.pages.qa.subtitle);
}

export default async function Page({ params }: PageProps<"/[lang]/voprosy">) {
  const { locale, t } = await pageLocale(params);
  void locale;
  const items = [...t.faq.items, ...t.niche.faq];
  const ld = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })) };
  return (
    <div className="container-x py-12">
      {/* nosemgrep: slotflow-no-raw-html -- JSON-LD built from our own data, "<" is escaped so it cannot close the tag */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <PageHead title={t.pages.qa.title} intro={t.pages.qa.subtitle} />
      <div className="max-w-3xl space-y-3">
        {items.map((i) => (
          <details key={i.q} className="card p-4"><summary className="cursor-pointer font-semibold">{i.q}</summary><p className="mt-2 text-muted">{i.a}</p></details>
        ))}
      </div>
    </div>
  );
}
